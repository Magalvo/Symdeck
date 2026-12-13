import { describe, expect, it, vi } from "vitest";

import { checkHealth } from "./health";

describe("checkHealth", () => {
  it("reports degraded when the query outlasts the timeout, without hanging", async () => {
    const logError = vi.fn();
    const neverAnswers = { execute: () => new Promise<never>(() => undefined) };

    const startedAt = Date.now();
    const result = await checkHealth(neverAnswers, { timeoutMs: 50, logError });

    expect(result).toEqual({ status: "degraded", database: "down" });
    expect(Date.now() - startedAt).toBeLessThan(1000);
    expect(logError).toHaveBeenCalledOnce();
  });

  it("reports degraded when the query rejects, and does not throw", async () => {
    const logError = vi.fn();
    const failing = { execute: () => Promise.reject(new Error("connection refused")) };

    await expect(checkHealth(failing, { logError })).resolves.toEqual({
      status: "degraded",
      database: "down",
    });
  });

  it("reports ok when the query answers", async () => {
    const answering = { execute: () => Promise.resolve([{ one: 1 }]) };

    await expect(checkHealth(answering)).resolves.toEqual({ status: "ok", database: "up" });
  });
});

/**
 * A database whose every query waits until the test releases it, and which counts the
 * probes that reach it: each transaction, and each query sent outside one.
 */
function heldDatabase() {
  let release: () => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const held = new Promise<unknown>((resolve, reject) => {
    release = () => {
      resolve([{ one: 1 }]);
    };
    fail = reject;
  });
  const sent = { count: 0 };
  const queries = { execute: () => held };
  const database = {
    execute: () => {
      sent.count += 1;
      return held;
    },
    transaction: <T>(run: (tx: typeof queries) => Promise<T>): Promise<T> => {
      sent.count += 1;
      return run(queries);
    },
  };
  return { database, sent, release: () => release(), fail: (error: Error) => fail(error) };
}

describe("checkHealth: single flight (WS-245)", () => {
  it("two probes during one held query send one query and get the same answer", async () => {
    const { database, sent, release } = heldDatabase();

    const first = checkHealth(database, { timeoutMs: 1000 });
    const second = checkHealth(database, { timeoutMs: 1000 });
    release();

    const answers = await Promise.all([first, second]);
    expect(sent.count).toBe(1);
    expect(answers).toEqual([
      { status: "ok", database: "up" },
      { status: "ok", database: "up" },
    ]);
  });

  it("a probe after an answer sends a new query", async () => {
    const { database, sent, release } = heldDatabase();
    release();

    await checkHealth(database, { timeoutMs: 1000 });
    await checkHealth(database, { timeoutMs: 1000 });

    expect(sent.count).toBe(2);
  });

  it("two probes sharing a failed check each log the unchanged line", async () => {
    const { database, fail } = heldDatabase();
    const firstLog = vi.fn<(message: string) => void>();
    const secondLog = vi.fn<(message: string) => void>();

    const first = checkHealth(database, { timeoutMs: 1000, logError: firstLog });
    const second = checkHealth(database, { timeoutMs: 1000, logError: secondLog });
    fail(Object.assign(new Error("Failed query: select 1"), { code: "57014" }));

    await expect(Promise.all([first, second])).resolves.toEqual([
      { status: "degraded", database: "down" },
      { status: "degraded", database: "down" },
    ]);
    for (const log of [firstLog, secondLog]) {
      expect(log).toHaveBeenCalledOnce();
      expect(log).toHaveBeenCalledWith(
        "Health check failed: database unreachable (Error code=57014)",
      );
    }
  });
});
