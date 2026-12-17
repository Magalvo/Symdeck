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
