// WS-248: a session's side of a work-item reservation (WT-36 decision 4). It renews,
// publishes the WI branch, records a checkpoint on the task and releases, and resumes the
// published branch in another session. It calls `/api/v1` and Git through `SessionDeps`.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { z } from "zod";

import type { Failure, InputArgument, ItemOf, SuccessOf } from "@/lib/contract-client/core";
import type { EndpointContract } from "@/lib/openapi/contract";
import { createCommentContract, listCommentsContract } from "@/lib/schemas/comments";
import {
  acquireWorkItemContract,
  inspectWorkItemContract,
  releaseWorkItemContract,
  renewWorkItemContract,
} from "@/lib/schemas/work-item-reservations";

/** How often a working session renews (WT-36 decision 3). */
export const RENEW_INTERVAL_MS = 5 * 60 * 1000;

/** Attempts of one acquisition with the same session UUID when Symdeck does not answer. */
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

export interface SessionDeps {
  api: SessionApi;
  /** Runs `git` with `args` in the session's worktree. */
  git: (args: string[]) => Promise<GitResult>;
  /** Where this worktree keeps its acquisition, inside its Git directory. */
  stateFile: string;
  config: { project: string; repository: string };
  out: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  randomUUID: () => string;
}

const stateSchema = z.object({
  workItem: z.int().positive(),
  branch: z.string().min(1),
  taskId: z.uuid(),
  sessionId: z.uuid(),
  acquisitionId: z.uuid(),
  expiresAt: z.iso.datetime(),
  status: z.enum(["held", "unconfirmed", "lost"]),
});
export type WorkItemState = z.infer<typeof stateSchema>;

/** The acquisition this worktree holds, or `undefined` when it holds none. */
export function readState(file: string): WorkItemState | undefined {
  if (!existsSync(file)) return undefined;
  return stateSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}

function writeState(file: string, state: WorkItemState): void {
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

/**
 * Records `status` for the acquisition `state` names, unless the file has meanwhile been
 * removed or replaced (a pause or a new start while the heartbeat was renewing).
 */
function updateState(file: string, state: WorkItemState, change: Partial<WorkItemState>) {
  const current = readState(file);
  if (current?.acquisitionId !== state.acquisitionId) return undefined;
  const next = { ...current, ...change };
  writeState(file, next);
  return next;
}

function reference(deps: SessionDeps, workItem: number) {
  return {
    projectId: deps.config.project,
    repositoryId: deps.config.repository,
    workItemNumber: String(workItem),
  };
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

async function git(deps: SessionDeps, args: string[]): Promise<string> {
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

/** Renews `state` once and records the outcome. */
async function renew(deps: SessionDeps, state: WorkItemState): Promise<WorkItemState> {
  const answer = await deps.api.call(renewWorkItemContract, {
    params: reference(deps, state.workItem),
    body: { sessionId: state.sessionId, acquisitionId: state.acquisitionId },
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
      `The reservation of WI-${String(state.workItem)} is lost. Stop implementing and ` +
        "publishing; run `start` again to reconcile.",
    );
  }
  if (answer.error.kind === "unreachable") {
    updateState(deps.stateFile, state, { status: "unconfirmed" });
    throw new Stop(
      EXIT.unconfirmed,
      `The reservation of WI-${String(state.workItem)} is unconfirmed: ` +
        `${answer.error.message} Pause implementing and publishing until \`renew\` succeeds.`,
    );
  }
  throw new Stop(EXIT.failed, describeFailure(answer.error));
}

async function heartbeat(deps: SessionDeps): Promise<number> {
  requireState(deps);
  for (;;) {
    await deps.sleep(RENEW_INTERVAL_MS);
    const state = readState(deps.stateFile);
    if (!state) return EXIT.ok;
    try {
      await renew(deps, state);
    } catch (error) {
      if (!(error instanceof Stop) || error.code !== EXIT.unconfirmed) throw error;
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
  deps.out(
    `WI-${String(state.workItem)} on ${state.branch}: ${state.status}, ` +
      `expires at ${state.expiresAt}.`,
  );
  if (state.status === "held") return EXIT.ok;
  return state.status === "lost" ? EXIT.notHeld : EXIT.unconfirmed;
}

/** Reconfirms the reservation, then pushes the WI branch. Answers the pushed commit. */
async function publish(deps: SessionDeps, state: WorkItemState): Promise<string> {
  const branch = await git(deps, ["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch !== state.branch) {
    throw new Stop(EXIT.failed, `Check out ${state.branch} first; HEAD is on ${branch}.`);
  }
  const current = await renew(deps, state);
  await git(deps, ["push", "origin", `HEAD:refs/heads/${current.branch}`]);
  const commit = await git(deps, ["rev-parse", "HEAD"]);
  deps.out(`Published ${current.branch} at ${commit}.`);
  return commit;
}

function option(args: string[], name: string): string {
  const index = args.indexOf(name);
  const value = index === -1 ? undefined : args[index + 1];
  if (value === undefined || value.trim() === "") {
    throw new Stop(EXIT.failed, `pause needs ${name} <text>.`);
  }
  return value.trim();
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

async function pause(deps: SessionDeps, args: string[]): Promise<number> {
  const progress = option(args, "--progress");
  const next = option(args, "--next");
  const state = requireState(deps);
  if ((await git(deps, ["status", "--porcelain"])) !== "") {
    throw new Stop(EXIT.failed, "Commit your changes first: unpublished files would be lost.");
  }
  const commit = await publish(deps, state);
  const note = await deps.api.call(createCommentContract, {
    params: { taskId: state.taskId },
    body: { body: checkpointNote({ branch: state.branch, commit, progress, next }) },
  });
  if (!note.ok)
    throw new Stop(EXIT.failed, `The checkpoint was not recorded: ${describeFailure(note.error)}`);
  const released = await deps.api.call(releaseWorkItemContract, {
    params: reference(deps, state.workItem),
    body: { sessionId: state.sessionId, acquisitionId: state.acquisitionId },
  });
  if (!released.ok) {
    throw new Stop(EXIT.failed, `The release failed: ${describeFailure(released.error)}`);
  }
  rmSync(deps.stateFile, { force: true });
  deps.out(`Released WI-${String(state.workItem)} after the checkpoint.`);
  return EXIT.ok;
}

const USAGE =
  "Usage: node --run work-item -- start WI-NNN | renew | heartbeat | status | publish | " +
  "pause --progress <text> --next <text>";

/** Runs one command; answers the process exit code. */
export async function runWorkItem(args: string[], deps: SessionDeps): Promise<number> {
  try {
    switch (args[0]) {
      case "start":
        return await start(deps, args[1]);
      case "renew": {
        const state = await renew(deps, requireState(deps));
        deps.out(`Renewed WI-${String(state.workItem)} until ${state.expiresAt}.`);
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

/** The WI doc on `origin/main`: its branch and task title (WS-248, "Identity"). */
async function workItemDoc(deps: SessionDeps, workItem: number) {
  const prefix = `docs/work-items/WI-${String(workItem).padStart(3, "0")}-`;
  const files = (await git(deps, ["ls-tree", "--name-only", "origin/main", "docs/work-items/"]))
    .split("\n")
    .filter((file) => file.startsWith(prefix) && file.endsWith(".md"));
  const [file] = files;
  if (file === undefined || files.length > 1) {
    throw new Stop(EXIT.failed, `origin/main has no single work-item doc ${prefix}*.md.`);
  }
  const heading = (await git(deps, ["show", `origin/main:${file}`])).split("\n")[0] ?? "";
  const title = heading.replace(/^#\s+/, "").trim();
  if (!heading.startsWith("# ") || title === "") {
    throw new Stop(EXIT.failed, `${file} has no title heading.`);
  }
  const slug = file.slice("docs/work-items/".length, -".md".length).toLowerCase();
  return { branch: slug, title };
}

async function acquire(
  deps: SessionDeps,
  workItem: number,
  doc: { branch: string; title: string },
): Promise<WorkItemState> {
  const params = reference(deps, workItem);
  // One attempt: a lost response is retried with the same session (WT-36 decision 3).
  const sessionId = deps.randomUUID();
  for (let attempt = 1; ; attempt += 1) {
    const answer = await deps.api.call(acquireWorkItemContract, {
      params,
      body: { sessionId, title: doc.title },
    });
    if (answer.ok) {
      const state: WorkItemState = {
        workItem,
        branch: doc.branch,
        sessionId,
        ...answer.value,
        status: "held",
      };
      writeState(deps.stateFile, state);
      return state;
    }
    if (answer.error.kind === "unreachable" && attempt < ACQUIRE_ATTEMPTS) continue;
    if (answer.error.kind === "unreachable") {
      throw new Stop(
        EXIT.unconfirmed,
        `${answer.error.message} WI-${String(workItem)} may be reserved by this session: run \`start\` again.`,
      );
    }
    if (!isProblem(answer.error, "work_item_reserved")) {
      throw new Stop(EXIT.failed, describeFailure(answer.error));
    }
    const current = await deps.api.call(inspectWorkItemContract, { params });
    const holder = current.ok ? current.value.holder : null;
    throw new Stop(
      EXIT.notHeld,
      holder === null
        ? `Another session holds WI-${String(workItem)}. Choose another work-item.`
        : `${holder.name} holds WI-${String(workItem)} until ${holder.expiresAt}. ` +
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
    await git(deps, ["switch", branch]);
    if (published && (await deps.git(["merge", "--ff-only", `origin/${branch}`])).code !== 0) {
      throw new Stop(
        EXIT.failed,
        `The local ${branch} and the published one have diverged. Reconcile them before editing.`,
      );
    }
  } else if (published) {
    await git(deps, ["switch", "--create", branch, "--track", `origin/${branch}`]);
  } else {
    await git(deps, ["switch", "--create", branch, "--no-track", "origin/main"]);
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
  const note = comments.value
    .filter((comment) => comment.body.startsWith(CHECKPOINT_HEADING))
    .at(-1);
  if (note === undefined) {
    deps.out("No checkpoint note on the task: the published branch is the record of progress.");
    return;
  }
  deps.out(note.body);
  const noted = /at `([0-9a-f]{7,40})`/.exec(note.body)?.[1];
  const head = published ? await git(deps, ["rev-parse", `origin/${state.branch}`]) : undefined;
  if (head !== undefined && noted !== head) {
    deps.out(`The published branch is at ${head}, not at the checkpoint: read its log first.`);
  }
}

async function start(deps: SessionDeps, argument: string | undefined): Promise<number> {
  const match = /^WI-([1-9][0-9]{0,9})$/i.exec(argument ?? "");
  if (!match?.[1]) throw new Stop(EXIT.failed, USAGE);
  const workItem = Number(match[1]);
  const existing = readState(deps.stateFile);
  if (existing && existing.workItem !== workItem && existing.status !== "lost") {
    throw new Stop(
      EXIT.failed,
      `This worktree holds WI-${String(existing.workItem)}. Pause it before starting another.`,
    );
  }
  if ((await git(deps, ["status", "--porcelain"])) !== "") {
    throw new Stop(EXIT.failed, "Commit or remove the uncommitted changes first.");
  }
  await git(deps, ["fetch", "--prune", "origin"]);
  const doc = await workItemDoc(deps, workItem);
  // A start again in the same session reconfirms its acquisition rather than replacing it.
  const state =
    existing?.workItem === workItem && existing.status !== "lost"
      ? await renew(deps, existing)
      : await acquire(deps, workItem, doc);
  const published = await checkOut(deps, state.branch);
  const head = await git(deps, ["rev-parse", "HEAD"]);
  deps.out(
    `Holding WI-${String(workItem)} (task ${state.taskId}) until ${state.expiresAt}, on ` +
      `${state.branch} at ${head}: ` +
      (published ? "resumed the published branch." : "a new branch from origin/main."),
  );
  await reportCheckpoint(deps, state, published);
  deps.out("Keep `heartbeat` running in the background while you work.");
  return EXIT.ok;
}
