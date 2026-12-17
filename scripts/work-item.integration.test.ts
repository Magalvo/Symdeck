import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as reservationRoute from "@/app/api/v1/projects/[projectId]/work-items/[repositoryId]/[workItemNumber]/reservation/route";
import { POST as createProject } from "@/app/api/v1/projects/route";
import * as commentsRoute from "@/app/api/v1/tasks/[taskId]/comments/route";
import { commentPageSchema } from "@/lib/schemas/comments";
import { projectSchema } from "@/lib/schemas/projects";
import {
  apiRequest,
  bearerRequest,
  createTestAccount,
  createTestAgent,
  createTestToken,
  signInCookie,
} from "@/server/auth/testing";
import { getDb } from "@/server/db/client";

import { workItemDeps } from "./work-item";
import { readState, runWorkItem } from "./work-item-session";

const configuration = vi.hoisted(() => ({ repositories: {} }));
vi.mock(import("@/server/env"), async (importOriginal) => {
  const env = await importOriginal();
  return {
    ...env,
    getEnv: () => ({ ...env.getEnv(), WORK_ITEM_REPOSITORIES: configuration.repositories }),
  };
});

const BRANCH = "wi-248-resume-work-item";
const ORIGIN = "http://symdeck.test";

type Handler = (request: Request, context: { params: Promise<object> }) => Promise<Response>;

/** A `fetch` that answers through the route handlers, as Symdeck would over HTTP. */
const dispatch: typeof fetch = async (input, init) => {
  const request = new Request(input, init);
  const path = new URL(request.url).pathname;
  const routes: [RegExp, Record<string, Handler>, string[]][] = [
    [
      /^\/api\/v1\/projects\/([^/]+)\/work-items\/([^/]+)\/([^/]+)\/reservation$/,
      reservationRoute as unknown as Record<string, Handler>,
      ["projectId", "repositoryId", "workItemNumber"],
    ],
    [
      /^\/api\/v1\/tasks\/([^/]+)\/comments$/,
      commentsRoute as unknown as Record<string, Handler>,
      ["taskId"],
    ],
  ];
  for (const [pattern, module, names] of routes) {
    const match = pattern.exec(path);
    const handler = module[request.method];
    if (match && handler) {
      const params = Object.fromEntries(
        names.map((name, i) => [name, decodeURIComponent(match[i + 1] ?? "")]),
      );
      return handler(request, { params: Promise.resolve(params) });
    }
  }
  throw new Error(`No route for ${request.method} ${path}`);
};

let root: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    "git",
    ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
    { cwd, encoding: "utf8" },
  ).trim();
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "work-item-git-"));
  const remote = join(root, "remote.git");
  git(root, "init", "--bare", "--initial-branch=main", remote);
  const seed = join(root, "seed");
  git(root, "clone", remote, seed);
  mkdirSync(join(seed, "docs", "work-items"), { recursive: true });
  writeFileSync(
    join(seed, "docs", "work-items", `WI-248-resume-work-item.md`),
    "# WI-248 — Resume a work-item in another session\n\n- Status: Approved (with WT-36)\n",
  );
  git(seed, "add", ".");
  git(seed, "commit", "-m", "docs: WI-248");
  git(seed, "push", "origin", "HEAD:refs/heads/main");
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

async function setup() {
  await createTestAccount({ email: "manager@example.com", role: "manager" });
  const cookie = await signInCookie("manager@example.com");
  const response = await createProject(
    apiRequest("POST", "/api/v1/projects", { cookie, body: { key: "OPA", name: "Symdeck" } }),
    undefined,
  );
  expect(response.status).toBe(201);
  const project = projectSchema.parse(await response.json());
  configuration.repositories = { symdeck: project.id };

  /** A session: its own clone of the remote, agent account and output. */
  async function session(name: string) {
    const account = await createTestAgent({
      name,
      role: "worker_agent",
      scopes: ["projects:read", "tasks:read", "tasks:write", "comments:write"],
      projectIds: [project.id],
    });
    const { token } = await createTestToken(account.id);
    const cwd = join(root, name.replace(/\s/g, "-"));
    git(root, "clone", join(root, "remote.git"), cwd);
    const lines: string[] = [];
    const deps = await workItemDeps({
      cwd,
      env: {
        OPANEL_URL: ORIGIN,
        OPANEL_TOKEN: token,
        OPANEL_WORK_ITEM_PROJECT: "OPA",
        OPANEL_WORK_ITEM_REPOSITORY: "symdeck",
      },
      fetch: dispatch,
      out: (line) => lines.push(line),
    });
    return {
      cwd,
      lines,
      token,
      run: (...args: string[]) => runWorkItem(args, deps),
      state: () => readState(deps.stateFile),
      commit(file: string) {
        writeFileSync(join(cwd, file), `${file}\n`);
        git(cwd, "add", file);
        git(cwd, "commit", "-m", `work on ${file}`);
        return git(cwd, "rev-parse", "HEAD");
      },
    };
  }
  return { session };
}

function remoteBranches(): Record<string, string> {
  const output = git(root, "ls-remote", "--heads", join(root, "remote.git"));
  return Object.fromEntries(
    output.split("\n").map((line) => {
      const [sha = "", ref = ""] = line.split("\t");
      return [ref.replace("refs/heads/", ""), sha];
    }),
  );
}

async function holder(token: string) {
  const response = await reservationRoute.GET(
    bearerRequest("/api/v1/projects/OPA/work-items/symdeck/248/reservation", token),
    {
      params: Promise.resolve({ projectId: "OPA", repositoryId: "symdeck", workItemNumber: "248" }),
    },
  );
  expect(response.status).toBe(200);
  return (await response.json()) as { taskId: string; holder: { name: string } | null };
}

async function expireReservation() {
  await getDb().execute(
    sql`update work_item_reservations set expires_at = clock_timestamp() - interval '1 minute'`,
  );
}

// Each case runs some 40 git processes; under a full gate they take longer than 5 s.
describe("work-item command across sessions (WS-248)", { timeout: 60_000 }, () => {
  it("pauses with a checkpoint, and another session resumes the published branch", async () => {
    const { session } = await setup();
    const a = await session("Agent A");
    expect(await a.run("start", "WI-248")).toBe(0);
    expect(git(a.cwd, "rev-parse", "--abbrev-ref", "HEAD")).toBe(BRANCH);
    const taskId = a.state()?.taskId;
    const commit = a.commit("first.txt");

    expect(
      await a.run("pause", "--progress", "Wrote the first file", "--next", "Write the second"),
    ).toBe(0);

    expect(a.state()).toBeUndefined();
    expect(Object.keys(remoteBranches()).sort()).toEqual(["main", BRANCH].sort());
    expect(remoteBranches()[BRANCH]).toBe(commit);
    const reservation = await holder(a.token);
    expect(reservation).toEqual({ taskId, holder: null });
    const comments = await commentsRoute.GET(
      bearerRequest(`/api/v1/tasks/${String(taskId)}/comments`, a.token),
      { params: Promise.resolve({ taskId: String(taskId) }) },
    );
    const [note] = commentPageSchema.parse(await comments.json()).items;
    expect(note?.body).toContain("Wrote the first file");
    expect(note?.body).toContain("Write the second");
    expect(note?.body).toContain(commit);

    const b = await session("Agent B");
    expect(await b.run("start", "WI-248")).toBe(0);

    expect(b.state()?.taskId).toBe(taskId);
    expect(git(b.cwd, "rev-parse", "--abbrev-ref", "HEAD")).toBe(BRANCH);
    expect(git(b.cwd, "rev-parse", "HEAD")).toBe(commit);
    expect(b.lines.join("\n")).toContain("Write the second");
    expect((await holder(b.token)).holder?.name).toBe("Agent B");
    expect(Object.keys(remoteBranches()).sort()).toEqual(["main", BRANCH].sort());
  });

  it("resumes a published branch without a checkpoint after expiry, and the old session cannot publish", async () => {
    const { session } = await setup();
    const a = await session("Agent A");
    expect(await a.run("start", "WI-248")).toBe(0);
    const commit = a.commit("first.txt");
    expect(await a.run("publish")).toBe(0);
    // Session A stops here, before any checkpoint.

    const b = await session("Agent B");
    expect(await b.run("start", "WI-248")).toBe(2);
    expect(b.lines.join("\n")).toContain("Agent A");
    expect(b.state()).toBeUndefined();

    await expireReservation();
    expect(await b.run("start", "WI-248")).toBe(0);
    expect(git(b.cwd, "rev-parse", "HEAD")).toBe(commit);
    expect(b.lines.join("\n")).toContain("No checkpoint");

    a.commit("late.txt");
    expect(await a.run("publish")).toBe(2);
    expect(a.state()?.status).toBe("lost");
    expect(remoteBranches()[BRANCH]).toBe(commit);
    expect((await holder(b.token)).holder?.name).toBe("Agent B");
  });
});
