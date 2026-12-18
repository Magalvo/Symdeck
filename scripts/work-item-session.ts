// WS-248 and WS-249: a session's side of a work-item reservation (WT-36 decisions 4 to 6).
// It renews, publishes, pauses and resumes, and `select` / `takeover` choose what to work
// on. It calls `/api/v1` and Git through `SessionDeps`.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { z } from "zod";

import type { Failure, InputArgument, ItemOf, SuccessOf } from "@/lib/contract-client/core";
import type { EndpointContract } from "@/lib/openapi/contract";
import { createCommentContract, listCommentsContract } from "@/lib/schemas/comments";
import {
  acquireWorkItemContract,
  inspectWorkItemContract,
  releaseWorkItemContract,
  renewWorkItemContract,
  type ReservationKey,
} from "@/lib/schemas/work-item-reservations";

/** How often a working session renews (WT-36 decision 3). */
export const RENEW_INTERVAL_MS = 5 * 60 * 1000;

/** Attempts of one acquisition in one `start` when Symdeck does not answer. */
const ACQUIRE_ATTEMPTS = 3;

/** The first line of a checkpoint note on the task. */
export const CHECKPOINT_HEADING = "Work-item checkpoint";

export const EXIT = { ok: 0, failed: 1, notHeld: 2, unconfirmed: 3 } as const;

export type ApiFailure = Failure | { kind: "unreachable"; message: string };
export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiFailure };

export interface SessionApi {
  call<Contract extends EndpointContract>(
    contract: Contract,
    ...input: InputArgument<Contract>
  ): Promise<ApiResult<SuccessOf<Contract>>>;
  everyPage<Contract extends EndpointContract>(
    contract: Contract,
    ...input: InputArgument<Contract>
  ): Promise<ApiResult<ItemOf<Contract>[]>>;
}

export interface GitResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Where the reservations live: the project and the repository ID the operator mapped. */
export interface ReservationConfig {
  project: string;
  repository: string;
}

/** Whether the work-item branch has an open pull request. `unknown` when the check did not answer. */
export type PullRequestState = "open" | "none" | "unknown";

export interface SessionDeps {
  api: SessionApi;
  /** Runs `git` with `args` in the session's worktree. */
  git: (args: string[]) => Promise<GitResult>;
  /** Where this worktree keeps its acquisition, inside its Git directory. */
  stateFile: string;
  config: ReservationConfig;
  out: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  randomUUID: () => string;
  /** The open pull request on a branch, from the Git host rather than the task. */
  pullRequest: (branch: string) => Promise<PullRequestState>;
}

const stateSchema = z.object({
  workItem: z.int().positive(),
  branch: z.string().min(1),
  taskId: z.uuid(),
  sessionId: z.uuid(),
  acquisitionId: z.uuid(),
  expiresAt: z.iso.datetime(),
  status: z.enum(["held", "unconfirmed", "lost"]),
  /** The commit a recorded checkpoint names, once `pause` has recorded it. */
  checkpoint: z.string().optional(),
});
export type WorkItemState = z.infer<typeof stateSchema>;

/** An acquisition sent without an answer: the next `start` resends its session. */
const pendingSchema = z.object({ workItem: z.int().positive(), sessionId: z.uuid() });

/** The acquisition this worktree holds, or `undefined` when it holds none. */
export function readState(file: string): WorkItemState | undefined {
  if (!existsSync(file)) return undefined;
  return stateSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * Changes the recorded acquisition `state` names, unless the file has meanwhile been
 * removed or replaced (a pause or a new start while the heartbeat was renewing). The read
 * and the write are synchronous, so no other step of this process runs between them.
 */
function updateState(file: string, state: WorkItemState, change: Partial<WorkItemState>) {
  const current = readState(file);
  if (current?.acquisitionId !== state.acquisitionId) return undefined;
  const next = { ...current, ...change };
  writeJson(file, next);
  return next;
}

function label(workItem: number): string {
  return `WI-${String(workItem).padStart(3, "0")}`;
}

/** One work-item doc on `origin/main`, as `select` reads it (WS-249). */
interface ListedWorkItem {
  workItem: number;
  branch: string;
  title: string;
  status: string;
  dependencies: number[];
}

/** The body of one `- Name:` field, including indented continuation lines. */
function field(body: string, name: string): string {
  const lines = body.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`- ${name}:`));
  if (start < 0) return "";
  const collected = [lines[start]?.slice(`- ${name}:`.length) ?? ""];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.startsWith("- ") || line.startsWith("#")) break;
    collected.push(line);
  }
  return collected.join("\n").trim();
}

/**
 * The WI numbers a `Depends on:` line names. A line that starts with `none` names none,
 * even when the rest mentions a WI. `WI-N to WI-M` names every number in the range.
 */
function dependenciesOf(body: string): number[] {
  const text = field(body, "Depends on");
  if (text === "" || /^none\b/i.test(text)) return [];
  const numbers = new Set<number>();
  const rest = text.replace(/WI-(\d+)\s+to\s+WI-(\d+)/gi, (_match, from: string, to: string) => {
    const low = Math.min(Number(from), Number(to));
    const high = Math.max(Number(from), Number(to));
    for (let number = low; number <= high; number += 1) numbers.add(number);
    return " ";
  });
  for (const found of rest.matchAll(/WI-(\d+)/gi)) {
    const number = Number(found[1]);
    if (number >= 1 && number <= 2147483647) numbers.add(number);
  }
  return [...numbers];
}

function parseListed(file: string, body: string): ListedWorkItem | undefined {
  const matched = /^docs\/work-items\/(WI-(\d+)-.+)\.md$/.exec(file);
  if (!matched?.[1] || !matched[2]) return undefined;
  const heading = body.split("\n")[0] ?? "";
  const title = heading.replace(/^#\s+/, "").trim();
  const workItem = Number(matched[2]);
  if (!heading.startsWith("# ") || title === "" || workItem < 1 || workItem > 2147483647) {
    return undefined;
  }
  return {
    workItem,
    branch: matched[1].toLowerCase(),
    title,
    status: field(body, "Status"),
    dependencies: dependenciesOf(body),
  };
}

/** Approved items whose every dependency is Done, lowest number first (WT-36 decision 1). */
function eligibleWorkItems(docs: readonly ListedWorkItem[]): ListedWorkItem[] {
  const status = new Map(docs.map((doc) => [doc.workItem, doc.status]));
  return docs
    .filter(
      (doc) =>
        doc.status.startsWith("Approved") &&
        doc.dependencies.every((number) => status.get(number)?.startsWith("Done") === true),
    )
    .sort((left, right) => left.workItem - right.workItem);
}

function reservationParams(config: ReservationConfig, workItem: number) {
  return {
    projectId: config.project,
    repositoryId: config.repository,
    workItemNumber: String(workItem),
  };
}

function keyOf(state: WorkItemState): ReservationKey {
  return { sessionId: state.sessionId, acquisitionId: state.acquisitionId };
}

function isProblem(error: ApiFailure, code: string): boolean {
  return error.kind === "problem" && error.code === code;
}

function describeFailure(error: ApiFailure): string {
  switch (error.kind) {
    case "unreachable":
      return error.message;
    case "unexpected_response":
      return `Symdeck answered an unexpected ${String(error.status)}.`;
    default:
      return `${error.detail} (${error.code}, request ${error.requestId})`;
  }
}

class Stop extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

/** A failed call as a `Stop`: unanswered is exit 3, any other answer exit 1. */
function stopOn(error: ApiFailure, what: string): Stop {
  return new Stop(
    error.kind === "unreachable" ? EXIT.unconfirmed : EXIT.failed,
    `${what}: ${describeFailure(error)}`,
  );
}

/** Runs `git`, throwing a `Stop` when it fails. `deps.git` itself never throws. */
async function gitOrStop(deps: SessionDeps, args: string[]): Promise<string> {
  const result = await deps.git(args);
  if (result.code !== 0) {
    throw new Stop(EXIT.failed, `git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

function requireState(deps: SessionDeps): WorkItemState {
  const state = readState(deps.stateFile);
  if (!state) {
    throw new Stop(EXIT.failed, "This worktree holds no work-item. Run `start WI-NNN` first.");
  }
  return state;
}

/**
 * Renews `state` once and records the outcome. Lost when Symdeck says so or the expiry has
 * passed; unconfirmed on any other failure, which the next renewal may resolve.
 */
async function renew(deps: SessionDeps, state: WorkItemState): Promise<WorkItemState> {
  const answer = await deps.api.call(renewWorkItemContract, {
    params: reservationParams(deps.config, state.workItem),
    body: keyOf(state),
  });
  if (answer.ok) {
    return (
      updateState(deps.stateFile, state, { status: "held", expiresAt: answer.value.expiresAt }) ??
      state
    );
  }
  const expired = deps.now() >= Date.parse(state.expiresAt);
  if (isProblem(answer.error, "work_item_reservation_lost") || expired) {
    updateState(deps.stateFile, state, { status: "lost" });
    throw new Stop(
      EXIT.notHeld,
      `The reservation of ${label(state.workItem)} is lost. Stop implementing and ` +
        "publishing; run `start` again to reconcile.",
    );
  }
  updateState(deps.stateFile, state, { status: "unconfirmed" });
  throw new Stop(
    EXIT.unconfirmed,
    `The reservation of ${label(state.workItem)} is unconfirmed: ` +
      `${describeFailure(answer.error)} Pause implementing and publishing until \`renew\` ` +
      "succeeds.",
  );
}

async function heartbeat(deps: SessionDeps): Promise<number> {
  requireState(deps);
  for (;;) {
    await deps.sleep(RENEW_INTERVAL_MS);
    const state = readState(deps.stateFile);
    // Removed or being paused: the session has stopped working.
    if (!state || state.checkpoint !== undefined) return EXIT.ok;
    try {
      await renew(deps, state);
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      if (readState(deps.stateFile)?.acquisitionId !== state.acquisitionId) return EXIT.ok;
      if (error.code !== EXIT.unconfirmed) throw error;
      deps.out(error.message);
    }
  }
}

function status(deps: SessionDeps): number {
  const state = readState(deps.stateFile);
  if (!state) {
    deps.out("This worktree holds no work-item.");
    return EXIT.failed;
  }
  // A held state past its expiry means no renewal has answered since: the heartbeat stopped.
  const shown =
    state.status === "held" && deps.now() >= Date.parse(state.expiresAt)
      ? "unconfirmed"
      : state.status;
  deps.out(`${label(state.workItem)} on ${state.branch}: ${shown}, expires at ${state.expiresAt}.`);
  if (shown === "held") return EXIT.ok;
  return shown === "lost" ? EXIT.notHeld : EXIT.unconfirmed;
}

/** Reconfirms the reservation, then pushes the WI branch. Answers the pushed commit. */
async function publish(deps: SessionDeps, state: WorkItemState): Promise<string> {
  const branch = await gitOrStop(deps, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch !== state.branch) {
    throw new Stop(EXIT.failed, `Check out ${state.branch} first; HEAD is on ${branch}.`);
  }
  const current = await renew(deps, state);
  await gitOrStop(deps, ["push", "origin", `HEAD:refs/heads/${current.branch}`]);
  const commit = await gitOrStop(deps, ["rev-parse", "HEAD"]);
  deps.out(`Published ${current.branch} at ${commit}.`);
  return commit;
}

const pauseOptions = z.object({
  progress: z.string().trim().min(1),
  next: z.string().trim().min(1),
});

function parsePause(args: string[]) {
  const parsed = pauseOptions.safeParse(
    parseArgs({
      args,
      options: { progress: { type: "string" }, next: { type: "string" } },
      strict: false,
    }).values,
  );
  if (!parsed.success) throw new Stop(EXIT.failed, "pause needs --progress <text> --next <text>.");
  return parsed.data;
}

export function checkpointNote(input: {
  branch: string;
  commit: string;
  progress: string;
  next: string;
}): string {
  return [
    CHECKPOINT_HEADING,
    "",
    `- Branch: \`${input.branch}\` at \`${input.commit}\``,
    `- Progress: ${input.progress}`,
    `- Next: ${input.next}`,
  ].join("\n");
}

const CHECKPOINT_BRANCH = /^- Branch: `([^`]+)` at `([0-9a-f]{40})`$/m;

/**
 * Publishes, records the checkpoint and releases (WT-36 decision 4). A pause whose release
 * went unanswered is finished by running it again: the checkpoint is not recorded twice.
 */
async function pause(deps: SessionDeps, args: string[]): Promise<number> {
  const { progress, next } = parsePause(args);
  let state = requireState(deps);
  if ((await gitOrStop(deps, ["status", "--porcelain"])) !== "") {
    throw new Stop(EXIT.failed, "Commit your changes first: unpublished files would be lost.");
  }
  const head = await gitOrStop(deps, ["rev-parse", "HEAD"]);
  if (state.checkpoint !== head) {
    const commit = await publish(deps, state);
    const note = await deps.api.call(createCommentContract, {
      params: { taskId: state.taskId },
      body: { body: checkpointNote({ branch: state.branch, commit, progress, next }) },
    });
    if (!note.ok) throw stopOn(note.error, "The checkpoint was not recorded");
    state = updateState(deps.stateFile, state, { checkpoint: commit }) ?? state;
  }
  const released = await deps.api.call(releaseWorkItemContract, {
    params: reservationParams(deps.config, state.workItem),
    body: keyOf(state),
  });
  // After the checkpoint, an acquisition already gone needs no release.
  if (!released.ok && !isProblem(released.error, "work_item_reservation_lost")) {
    throw stopOn(released.error, "The release failed; run `pause` again to finish it");
  }
  rmSync(deps.stateFile, { force: true });
  deps.out(`Released ${label(state.workItem)} after the checkpoint.`);
  return EXIT.ok;
}

async function workItemFiles(deps: SessionDeps): Promise<string[]> {
  const listing = await gitOrStop(deps, [
    "ls-tree",
    "--name-only",
    "origin/main",
    "docs/work-items/",
  ]);
  return listing.split("\n").filter((file) => /^docs\/work-items\/WI-\d+-.+\.md$/.test(file));
}

/** Every parseable work-item doc on `origin/main`. */
async function listWorkItems(deps: SessionDeps): Promise<ListedWorkItem[]> {
  const docs: ListedWorkItem[] = [];
  for (const file of await workItemFiles(deps)) {
    const parsed = parseListed(file, await gitOrStop(deps, ["show", `origin/main:${file}`]));
    if (parsed) docs.push(parsed);
    else deps.out(`${file} was skipped: it has no title heading.`);
  }
  return docs;
}

/** The WI doc on `origin/main`: its branch and task title (WS-248, "Identity"). */
async function workItemDoc(deps: SessionDeps, workItem: number) {
  const prefix = `docs/work-items/${label(workItem)}-`;
  const files = (await workItemFiles(deps)).filter((file) => file.startsWith(prefix));
  const [file] = files;
  if (file === undefined || files.length !== 1) {
    throw new Stop(EXIT.failed, `origin/main has no single work-item doc ${prefix}*.md.`);
  }
  const doc = parseListed(file, await gitOrStop(deps, ["show", `origin/main:${file}`]));
  if (!doc) throw new Stop(EXIT.failed, `${file} has no title heading.`);
  return doc;
}

/**
 * Acquires with one session UUID, resent while Symdeck does not answer (WT-36 decision 3).
 * The UUID is kept until an answer comes, so a later `start` resends the same one.
 */
async function acquire(
  deps: SessionDeps,
  workItem: number,
  doc: { branch: string; title: string },
): Promise<WorkItemState> {
  const params = reservationParams(deps.config, workItem);
  const pendingFile = `${deps.stateFile}.pending`;
  const pending = existsSync(pendingFile)
    ? pendingSchema.safeParse(JSON.parse(readFileSync(pendingFile, "utf8")))
    : undefined;
  const sessionId =
    pending?.success === true && pending.data.workItem === workItem
      ? pending.data.sessionId
      : deps.randomUUID();
  writeJson(pendingFile, { workItem, sessionId });
  for (let attempt = 1; ; attempt += 1) {
    const answer = await deps.api.call(acquireWorkItemContract, {
      params,
      body: { sessionId, title: doc.title },
    });
    if (!answer.ok && answer.error.kind === "unreachable") {
      if (attempt < ACQUIRE_ATTEMPTS) continue;
      throw new Stop(
        EXIT.unconfirmed,
        `${answer.error.message} ${label(workItem)} may be reserved by this session: run ` +
          "`start` again, which resends the same session.",
      );
    }
    rmSync(pendingFile, { force: true });
    if (answer.ok) {
      const state: WorkItemState = {
        workItem,
        branch: doc.branch,
        sessionId,
        ...answer.value,
        status: "held",
      };
      writeJson(deps.stateFile, state);
      return state;
    }
    if (!isProblem(answer.error, "work_item_reserved")) {
      throw stopOn(answer.error, `${label(workItem)} was not acquired`);
    }
    const current = await deps.api.call(inspectWorkItemContract, { params });
    const holder = current.ok ? current.value.holder : null;
    throw new Stop(
      EXIT.notHeld,
      holder === null
        ? `Another session holds ${label(workItem)}. Choose another work-item.`
        : `${holder.name} holds ${label(workItem)} until ${holder.expiresAt}. ` +
            "Choose another work-item.",
    );
  }
}

async function refExists(deps: SessionDeps, ref: string): Promise<boolean> {
  return (await deps.git(["rev-parse", "--verify", "--quiet", ref])).code === 0;
}

/** Checks out the WI branch: the published one when it exists. Answers whether it was. */
async function checkOut(deps: SessionDeps, branch: string): Promise<boolean> {
  const published = await refExists(deps, `refs/remotes/origin/${branch}`);
  const local = await refExists(deps, `refs/heads/${branch}`);
  if (local) {
    await gitOrStop(deps, ["switch", branch]);
    if (published && (await deps.git(["merge", "--ff-only", `origin/${branch}`])).code !== 0) {
      throw new Stop(
        EXIT.failed,
        `The local ${branch} and the published one have diverged. Reconcile them before editing.`,
      );
    }
  } else if (published) {
    await gitOrStop(deps, ["switch", "--create", branch, "--track", `origin/${branch}`]);
  } else {
    await gitOrStop(deps, ["switch", "--create", branch, "--no-track", "origin/main"]);
  }
  return published;
}

/** Prints the newest checkpoint and how the published branch compares with it. */
async function reportCheckpoint(deps: SessionDeps, state: WorkItemState, published: boolean) {
  const comments = await deps.api.everyPage(listCommentsContract, {
    params: { taskId: state.taskId },
  });
  if (!comments.ok) {
    deps.out(`The checkpoint could not be read: ${describeFailure(comments.error)}`);
    return;
  }
  // Oldest first, so the last match is the newest checkpoint.
  const note = comments.value
    .filter(
      (comment) =>
        comment.body.startsWith(CHECKPOINT_HEADING) && CHECKPOINT_BRANCH.test(comment.body),
    )
    .at(-1);
  if (note === undefined) {
    deps.out("No checkpoint note on the task: the published branch is the record of progress.");
    return;
  }
  deps.out(note.body);
  const noted = CHECKPOINT_BRANCH.exec(note.body)?.[2] ?? "";
  if (!published) {
    deps.out(`The checkpoint names ${noted}, but ${state.branch} is not published.`);
    return;
  }
  const head = await gitOrStop(deps, ["rev-parse", `origin/${state.branch}`]);
  if (head === noted) return;
  const after = (await deps.git(["merge-base", "--is-ancestor", noted, head])).code === 0;
  deps.out(
    after
      ? `The published branch has commits after the checkpoint, up to ${head}: read its log.`
      : `The published branch at ${head} does not contain the checkpoint's commit: it was ` +
          "rewritten. Read its log before editing.",
  );
}

const workItemArgument = z
  .string()
  .regex(/^WI-[1-9][0-9]{0,9}$/i)
  .transform((value) => Number(value.slice(3)))
  .pipe(z.int().max(2147483647));

function beginMessage(existing: WorkItemState | undefined): Stop | undefined {
  if (existing && existing.status !== "lost") {
    return new Stop(
      EXIT.failed,
      `This worktree holds ${label(existing.workItem)}. Pause it before starting another.`,
    );
  }
  return undefined;
}

async function reportHeld(deps: SessionDeps, state: WorkItemState, published: boolean) {
  const head = await gitOrStop(deps, ["rev-parse", "HEAD"]);
  deps.out(
    `Holding ${label(state.workItem)} (task ${state.taskId}) until ${state.expiresAt}, on ` +
      `${state.branch} at ${head}: ` +
      (published ? "resumed the published branch." : "a new branch from origin/main."),
  );
  await reportCheckpoint(deps, state, published);
  deps.out("Keep `heartbeat` running in the background while you work.");
}

function takeoverNote(pull: PullRequestState): string {
  if (pull === "open") {
    return "Reuse the open pull request on this branch. Completion is its merge to main. Do not open another.";
  }
  if (pull === "unknown") {
    return (
      "The pull request state could not be checked. If one is open, reuse it and do not open " +
      "another. Completion is the merge to main."
    );
  }
  return "No open pull request on this branch. Completion is the merge to main.";
}

/** Refuses `start` when an open pull request cannot be ruled out (WT-36 decision 5). */
async function pullRequestForStart(
  deps: SessionDeps,
  doc: ListedWorkItem,
  mode: "start" | "takeover",
): Promise<PullRequestState> {
  const pull = await deps.pullRequest(doc.branch);
  if (mode === "takeover" || pull === "none") return pull;
  const name = label(doc.workItem);
  throw new Stop(
    EXIT.failed,
    pull === "open"
      ? `${name} has an open pull request. Continue it with \`takeover ${name}\`.`
      : `The pull request state of ${name} could not be checked, so start will not take it. ` +
          `Continue an open pull request with \`takeover ${name}\`.`,
  );
}

async function start(
  deps: SessionDeps,
  argument: string | undefined,
  mode: "start" | "takeover",
): Promise<number> {
  const parsed = workItemArgument.safeParse(argument);
  if (!parsed.success) throw new Stop(EXIT.failed, USAGE);
  const workItem = parsed.data;
  const existing = readState(deps.stateFile);
  const blocked = existing?.workItem === workItem ? undefined : beginMessage(existing);
  if (blocked) throw blocked;
  if ((await gitOrStop(deps, ["status", "--porcelain"])) !== "") {
    throw new Stop(EXIT.failed, "Commit or remove the uncommitted changes first.");
  }
  await gitOrStop(deps, ["fetch", "--prune", "origin"]);
  const doc = await workItemDoc(deps, workItem);
  const pull = await pullRequestForStart(deps, doc, mode);
  // A start again in the same session reconfirms its acquisition rather than replacing it.
  const held = existing?.workItem === workItem && existing.status !== "lost" ? existing : undefined;
  const state = held ? await renew(deps, held) : await acquire(deps, workItem, doc);
  let published: boolean;
  try {
    published = await checkOut(deps, state.branch);
  } catch (error) {
    // A fresh acquisition this session cannot work on is handed back at once.
    if (!held) {
      await deps.api.call(releaseWorkItemContract, {
        params: reservationParams(deps.config, workItem),
        body: keyOf(state),
      });
      rmSync(deps.stateFile, { force: true });
    }
    throw error;
  }
  await reportHeld(deps, state, published);
  if (mode === "takeover") deps.out(takeoverNote(pull));
  return EXIT.ok;
}

/**
 * Acquires the first eligible work-item nobody else holds and that has no open pull
 * request, and only then checks its branch out (WS-249).
 */
async function select(deps: SessionDeps): Promise<number> {
  const blocked = beginMessage(readState(deps.stateFile));
  if (blocked) throw blocked;
  if ((await gitOrStop(deps, ["status", "--porcelain"])) !== "") {
    throw new Stop(EXIT.failed, "Commit or remove the uncommitted changes first.");
  }
  await gitOrStop(deps, ["fetch", "--prune", "origin"]);
  const chosen = eligibleWorkItems(await listWorkItems(deps));
  if (chosen.length === 0) {
    throw new Stop(
      EXIT.failed,
      "No Approved work-item on origin/main has all its dependencies Done.",
    );
  }
  let heldByOther = false;
  for (const doc of chosen) {
    const pull = await deps.pullRequest(doc.branch);
    const name = label(doc.workItem);
    if (pull === "open") {
      deps.out(`${name} has an open pull request. Continue it with \`takeover ${name}\`.`);
      continue;
    }
    if (pull === "unknown") {
      deps.out(`The pull request state of ${name} could not be checked, so it was skipped.`);
      continue;
    }
    let state: WorkItemState;
    try {
      state = await acquire(deps, doc.workItem, doc);
    } catch (error) {
      if (!(error instanceof Stop) || error.code !== EXIT.notHeld) throw error;
      heldByOther = true;
      deps.out(error.message);
      continue;
    }
    try {
      const published = await checkOut(deps, state.branch);
      await reportHeld(deps, state, published);
      return EXIT.ok;
    } catch (error) {
      await deps.api.call(releaseWorkItemContract, {
        params: reservationParams(deps.config, doc.workItem),
        body: keyOf(state),
      });
      rmSync(deps.stateFile, { force: true });
      deps.out(error instanceof Stop ? error.message : "The branch could not be checked out.");
    }
  }
  throw new Stop(heldByOther ? EXIT.notHeld : EXIT.failed, "No eligible work-item can be taken.");
}

const USAGE =
  "Usage: node --run work-item -- select | start WI-NNN | takeover WI-NNN | renew | " +
  "heartbeat | status | publish | pause --progress <text> --next <text>";

/** Runs one command; answers the process exit code. */
export async function runWorkItem(args: string[], deps: SessionDeps): Promise<number> {
  try {
    switch (args[0]) {
      case "select":
        if (args.length > 1) throw new Stop(EXIT.failed, USAGE);
        return await select(deps);
      case "start":
        return await start(deps, args[1], "start");
      case "takeover":
        return await start(deps, args[1], "takeover");
      case "renew": {
        const state = await renew(deps, requireState(deps));
        deps.out(`Renewed ${label(state.workItem)} until ${state.expiresAt}.`);
        return EXIT.ok;
      }
      case "heartbeat":
        return await heartbeat(deps);
      case "status":
        return status(deps);
      case "publish":
        await publish(deps, requireState(deps));
        return EXIT.ok;
      case "pause":
        return await pause(deps, args.slice(1));
      default:
        deps.out(USAGE);
        return EXIT.failed;
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    deps.out(error.message);
    return error.code;
  }
}
