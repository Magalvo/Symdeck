import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EndpointContract } from "@/lib/openapi/contract";
import {
  acquireWorkItemContract,
  releaseWorkItemContract,
  renewWorkItemContract,
} from "@/lib/schemas/work-item-reservations";

import {
  type ApiResult,
  type PullRequestState,
  readState,
  runWorkItem,
  type SessionDeps,
  type WorkItemState,
} from "./work-item-session";

const FIVE_MINUTES = 5 * 60 * 1000;
const COMMIT = "a".repeat(40);
const lost = {
  ok: false,
  error: {
    kind: "problem",
    code: "work_item_reservation_lost",
    status: 409,
    title: "Conflict",
    detail: "The acquisition is gone.",
    requestId: "r",
  },
} as const;
const unreachable = { ok: false, error: { kind: "unreachable", message: "down" } } as const;

let directory: string;
let stateFile: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "work-item-"));
  stateFile = join(directory, "symdeck-work-item.json");
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

const held: WorkItemState = {
  workItem: 248,
  branch: "wi-248-resume-work-item",
  taskId: "00000000-0000-4000-8000-000000000001",
  sessionId: "00000000-0000-4000-8000-000000000002",
  acquisitionId: "00000000-0000-4000-8000-000000000003",
  expiresAt: new Date(Date.UTC(2026, 11, 17, 12, 30)).toISOString(),
  status: "held",
};

/** Deps whose API answers each call with the next queued result, recording every call. */
function deps(
  answers: ApiResult<unknown>[],
  { start = Date.UTC(2026, 11, 17, 12, 0), failSwitch = false } = {},
) {
  let time = start;
  let uuids = 0;
  const calls: { contract: EndpointContract; input: unknown }[] = [];
  const sleeps: number[] = [];
  const gitCalls: string[][] = [];
  const lines: string[] = [];
  const value: SessionDeps = {
    api: {
      call: (contract, ...input) => {
        calls.push({ contract, input: input[0] });
        const next = answers.shift();
        if (!next) throw new Error("no answer queued");
        return Promise.resolve(next as never);
      },
      everyPage: () => Promise.reject(new Error("unexpected list")),
    },
    git: (args) => {
      gitCalls.push(args);
      const answer = (stdout: string, code = 0) =>
        Promise.resolve({ code, stdout: `${stdout}\n`, stderr: code === 0 ? "" : "refused" });
      if (args[0] === "switch" && failSwitch) return answer("", 128);
      if (args[0] === "ls-tree") return answer("docs/work-items/WI-248-resume-work-item.md");
      if (args[0] === "show") return answer("# WI-248 — Resume a work-item in another session");
      if (args[0] !== "rev-parse") return answer("");
      if (args.includes("--abbrev-ref")) return answer(held.branch);
      if (args.includes("--verify")) return answer("", 1);
      return answer(COMMIT);
    },
    stateFile,
    config: { project: "OPA", repository: "symdeck" },
    pullRequest: () => Promise.resolve("none"),
    out: (line) => lines.push(line),
    sleep: (ms) => {
      sleeps.push(ms);
      time += ms;
      return Promise.resolve();
    },
    now: () => time,
    randomUUID: () => `00000000-0000-4000-8000-00000000010${String((uuids += 1) % 10)}`,
  };
  return { deps: value, calls, sleeps, gitCalls, lines };
}

function renewed(at: number) {
  return {
    ok: true,
    value: {
      taskId: held.taskId,
      acquisitionId: held.acquisitionId,
      expiresAt: new Date(at + 30 * 60_000).toISOString(),
    },
  } as const;
}

describe("work-item heartbeat (WS-248)", () => {
  it("renews every 5 minutes and stops once the state is removed", async () => {
    writeFileSync(stateFile, JSON.stringify(held));
    const start = Date.UTC(2026, 11, 17, 12, 0);
    const session = deps([renewed(start + FIVE_MINUTES), renewed(start + 2 * FIVE_MINUTES)]);
    const originalSleep = session.deps.sleep;
    let ticks = 0;
    session.deps.sleep = async (ms) => {
      await originalSleep(ms);
      ticks += 1;
      if (ticks === 3) rmSync(stateFile);
    };

    expect(await runWorkItem(["heartbeat"], session.deps)).toBe(0);

    expect(session.sleeps).toEqual([FIVE_MINUTES, FIVE_MINUTES, FIVE_MINUTES]);
    expect(session.calls.map((call) => call.contract)).toEqual([
      renewWorkItemContract,
      renewWorkItemContract,
    ]);
    expect(session.calls[0]?.input).toEqual({
      params: { projectId: "OPA", repositoryId: "symdeck", workItemNumber: "248" },
      body: { sessionId: held.sessionId, acquisitionId: held.acquisitionId },
    });
  });

  it("records an unanswered renewal as unconfirmed and the next answer as held", async () => {
    writeFileSync(stateFile, JSON.stringify(held));
    const start = Date.UTC(2026, 11, 17, 12, 0);
    const session = deps([unreachable, renewed(start + 2 * FIVE_MINUTES), lost]);
    const states: (string | undefined)[] = [];
    const originalSleep = session.deps.sleep;
    session.deps.sleep = async (ms) => {
      states.push(readState(stateFile)?.status);
      await originalSleep(ms);
    };

    expect(await runWorkItem(["heartbeat"], session.deps)).toBe(2);

    expect(states).toEqual(["held", "unconfirmed", "held"]);
    expect(readState(stateFile)?.status).toBe("lost");
  });

  it("stops as lost when the last known expiry passes unconfirmed", async () => {
    writeFileSync(stateFile, JSON.stringify(held));
    const session = deps(Array.from({ length: 6 }, () => unreachable));

    expect(await runWorkItem(["heartbeat"], session.deps)).toBe(2);

    expect(readState(stateFile)?.status).toBe("lost");
    expect(session.sleeps).toHaveLength(6);
  });
});

describe("work-item publication while the reservation is not confirmed (WS-248)", () => {
  for (const [name, answer, code] of [
    ["unanswered", unreachable, 3],
    ["lost", lost, 2],
  ] as const) {
    it(`pushes and releases nothing when the reconfirmation is ${name}`, async () => {
      writeFileSync(stateFile, JSON.stringify(held));
      const publish = deps([answer]);
      expect(await runWorkItem(["publish"], publish.deps)).toBe(code);
      expect(publish.gitCalls.filter((args) => args[0] === "push")).toEqual([]);

      writeFileSync(stateFile, JSON.stringify(held));
      const pause = deps([answer]);
      expect(
        await runWorkItem(["pause", "--progress", "Half done", "--next", "Finish"], pause.deps),
      ).toBe(code);
      expect(pause.gitCalls.filter((args) => args[0] === "push")).toEqual([]);
      expect(pause.calls.map((call) => call.contract)).not.toContain(releaseWorkItemContract);

      const status = deps([]);
      expect(await runWorkItem(["status"], status.deps)).toBe(code);
      expect(status.lines.join("\n")).toContain(name === "lost" ? "lost" : "unconfirmed");
    });
  }
});

const unexpected = {
  ok: false,
  error: { kind: "unexpected_response", status: 503, requestId: null },
} as const;
const released = { ok: true, value: null } as const;
const commented = { ok: true, value: {} } as const;
const acquired = {
  ok: true,
  value: { taskId: held.taskId, acquisitionId: held.acquisitionId, expiresAt: held.expiresAt },
} as const;

describe("work-item recovery from unanswered steps (WS-248 review)", () => {
  it("keeps the heartbeat running, unconfirmed, on an unexpected answer", async () => {
    writeFileSync(stateFile, JSON.stringify(held));
    const session = deps([unexpected, lost]);
    const states: (string | undefined)[] = [];
    const originalSleep = session.deps.sleep;
    session.deps.sleep = async (ms) => {
      states.push(readState(stateFile)?.status);
      await originalSleep(ms);
    };

    expect(await runWorkItem(["heartbeat"], session.deps)).toBe(2);
    expect(states).toEqual(["held", "unconfirmed"]);
  });

  it("retries an unanswered acquisition in a later start with the same session", async () => {
    const first = deps([unreachable, unreachable, unreachable]);
    expect(await runWorkItem(["start", "WI-248"], first.deps)).toBe(3);
    const sessions = first.calls.map(
      (call) => (call.input as { body: { sessionId: string } }).body.sessionId,
    );
    expect(new Set(sessions).size).toBe(1);

    const second = deps([acquired, { ok: true, value: [] }]);
    second.deps.api.everyPage = () => Promise.resolve({ ok: true, value: [] } as never);
    second.deps.randomUUID = () => "00000000-0000-4000-8000-000000000999";
    expect(await runWorkItem(["start", "WI-248"], second.deps)).toBe(0);
    expect(second.calls[0]?.contract).toBe(acquireWorkItemContract);
    expect((second.calls[0]?.input as { body: { sessionId: string } }).body.sessionId).toBe(
      sessions[0],
    );
    expect(readState(stateFile)?.sessionId).toBe(sessions[0]);
  });

  it("releases the reservation when the branch cannot be checked out", async () => {
    const session = deps([acquired, released], { failSwitch: true });
    expect(await runWorkItem(["start", "WI-248"], session.deps)).toBe(1);
    expect(session.calls.map((call) => call.contract)).toEqual([
      acquireWorkItemContract,
      releaseWorkItemContract,
    ]);
    expect(readState(stateFile)).toBeUndefined();
  });

  it("finishes a pause whose release went unanswered without a second note or push", async () => {
    writeFileSync(stateFile, JSON.stringify(held));
    const first = deps([renewed(Date.UTC(2026, 11, 17, 12, 0)), commented, unreachable]);
    const args = ["pause", "--progress", "Half done", "--next", "Finish"];
    expect(await runWorkItem(args, first.deps)).toBe(3);
    expect(readState(stateFile)?.checkpoint).toBe(COMMIT);

    const second = deps([lost]);
    expect(await runWorkItem(args, second.deps)).toBe(0);
    expect(second.calls.map((call) => call.contract)).toEqual([releaseWorkItemContract]);
    expect(second.gitCalls.filter((call) => call[0] === "push")).toEqual([]);
    expect(readState(stateFile)).toBeUndefined();
  });

  it("reports a held reservation past its expiry as unconfirmed", async () => {
    writeFileSync(stateFile, JSON.stringify(held));
    const session = deps([], { start: Date.UTC(2026, 11, 17, 12, 31) });
    expect(await runWorkItem(["status"], session.deps)).toBe(3);
    expect(session.lines.join("\n")).toContain("unconfirmed");
  });
});

const reserved = {
  ok: false,
  error: {
    kind: "problem",
    code: "work_item_reserved",
    status: 409,
    title: "Conflict",
    detail: "Held.",
    requestId: "r",
  },
} as const;
const seen = {
  ok: true,
  value: { taskId: held.taskId, holder: { name: "Other", expiresAt: held.expiresAt } },
} as const;

function workItemDoc(
  number: number,
  slug: string,
  status: string,
  depends: string,
): [string, string] {
  const name = `WI-${String(number).padStart(3, "0")}-${slug}`;
  return [
    `docs/work-items/${name}.md`,
    `# ${name} — ${slug}\n\n- Status: ${status}\n- Depends on: ${depends}\n`,
  ];
}

/** A catalog of work-item docs on `origin/main`, with a pull-request answer per branch. */
function selection(
  docs: Record<string, string>,
  answers: ApiResult<unknown>[],
  pulls: Record<string, PullRequestState> = {},
) {
  const session = deps(answers);
  const gitCalls: string[][] = [];
  session.deps.git = (args) => {
    gitCalls.push(args);
    const answer = (stdout: string, code = 0) =>
      Promise.resolve({ code, stdout: `${stdout}\n`, stderr: code === 0 ? "" : "refused" });
    if (args[0] === "ls-tree") return answer(Object.keys(docs).join("\n"));
    if (args[0] === "show") {
      const file = (args[1] ?? "").replace(/^origin\/main:/, "");
      const body = docs[file];
      return body === undefined ? answer("missing", 128) : answer(body);
    }
    if (args[0] === "switch" && readState(stateFile) === undefined) {
      return answer("checked out before the reservation", 128);
    }
    if (args[0] === "rev-parse" && args.includes("--verify")) return answer("", 1);
    if (args[0] === "rev-parse") return answer(COMMIT);
    return answer("");
  };
  session.deps.pullRequest = (branch) => Promise.resolve(pulls[branch] ?? "none");
  session.deps.api.everyPage = () => Promise.resolve({ ok: true, value: [] } as never);
  return { deps: session.deps, lines: session.lines, calls: session.calls, gitCalls };
}

describe("work-item selection (WS-249)", () => {
  const docs = Object.fromEntries([
    workItemDoc(248, "done", "Done", "none"),
    workItemDoc(249, "next", "Approved (with WT-36)", "WI-248"),
    workItemDoc(250, "later", "Approved (with WT-36)", "none (builds on WI-123)"),
    workItemDoc(216, "proposed", "Proposed", "none"),
    workItemDoc(251, "blocked", "Approved (with WT-36)", "WI-216"),
  ]);
  const branch = "wi-249-next";

  it("acquires the lowest Approved item whose dependencies are Done, and checks out only then", async () => {
    const session = selection(docs, [acquired]);

    expect(await runWorkItem(["select"], session.deps)).toBe(0);

    expect(readState(stateFile)?.workItem).toBe(249);
    const acquireAt = session.calls.findIndex((call) => call.contract === acquireWorkItemContract);
    const switchAt = session.gitCalls.findIndex((args) => args[0] === "switch");
    expect(acquireAt).toBeGreaterThanOrEqual(0);
    expect(switchAt).toBeGreaterThan(-1);
    expect(session.gitCalls[switchAt]).toEqual([
      "switch",
      "--create",
      branch,
      "--no-track",
      "origin/main",
    ]);
    expect(session.gitCalls.slice(0, switchAt).some((args) => args[0] === "switch")).toBe(false);
  });

  it("moves to the next eligible item when another session holds the first", async () => {
    const session = selection(docs, [reserved, seen, acquired]);

    expect(await runWorkItem(["select"], session.deps)).toBe(0);

    expect(readState(stateFile)?.workItem).toBe(250);
    expect(session.lines.join("\n")).toContain("Other holds WI-249");
    expect(session.gitCalls.filter((args) => args[0] === "switch")).toEqual([
      ["switch", "--create", "wi-250-later", "--no-track", "origin/main"],
    ]);
  });

  it("counts a dependency range and treats a missing dependency doc as not Done", async () => {
    const ranged = Object.fromEntries([
      workItemDoc(247, "first", "Done", "none"),
      workItemDoc(248, "second", "Done", "none"),
      workItemDoc(252, "range", "Approved (with WT-36)", "WI-247 to WI-248"),
      workItemDoc(253, "gap", "Approved (with WT-36)", "WI-999"),
    ]);
    const session = selection(ranged, [acquired]);

    expect(await runWorkItem(["select"], session.deps)).toBe(0);

    expect(readState(stateFile)?.workItem).toBe(252);
  });

  it("stops when an acquisition goes unanswered instead of taking the next item", async () => {
    const session = selection(docs, [unreachable, unreachable, unreachable]);

    expect(await runWorkItem(["select"], session.deps)).toBe(3);

    expect(readState(stateFile)).toBeUndefined();
    expect(
      session.calls.map(
        (call) => (call.input as { params: { workItemNumber: string } }).params.workItemNumber,
      ),
    ).toEqual(["249", "249", "249"]);
  });

  it("skips an open pull request and one it cannot check, and start refuses both", async () => {
    const open = selection(docs, [acquired], { [branch]: "open", "wi-250-later": "unknown" });
    expect(await runWorkItem(["select"], open.deps)).toBe(1);
    expect(readState(stateFile)).toBeUndefined();
    expect(open.lines.join("\n")).toContain("takeover WI-249");
    expect(open.lines.join("\n")).toContain("WI-250");
    expect(open.gitCalls.some((args) => args[0] === "switch")).toBe(false);

    const refused = selection(docs, []);
    refused.deps.pullRequest = () => Promise.resolve("open");
    expect(await runWorkItem(["start", "WI-249"], refused.deps)).toBe(1);
    expect(refused.calls).toEqual([]);

    const unchecked = selection(docs, []);
    unchecked.deps.pullRequest = () => Promise.resolve("unknown");
    expect(await runWorkItem(["start", "WI-249"], unchecked.deps)).toBe(1);
    expect(unchecked.calls).toEqual([]);

    const taken = selection(docs, [acquired, { ok: true, value: [] }]);
    taken.deps.pullRequest = () => Promise.resolve("open");
    expect(await runWorkItem(["takeover", "WI-249"], taken.deps)).toBe(0);
    expect(taken.lines.join("\n")).toContain("Reuse the open pull request");
    expect(taken.lines.join("\n")).toContain("Completion is its merge to main");
  });
});
