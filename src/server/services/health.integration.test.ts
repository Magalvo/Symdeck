import { randomUUID } from "node:crypto";

import { type SQL, sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { describe, expect, it, vi } from "vitest";

import { getDb } from "@/server/db/client";
import { getEnv } from "@/server/env";

import { checkHealth, type HealthProbeQueries, type HealthProbeTarget } from "./health";

describe("checkHealth against PostgreSQL", () => {
  it("reports ok for the real test database", async () => {
    await expect(checkHealth(getDb())).resolves.toEqual({ status: "ok", database: "up" });
  });

  it("reports degraded for a database that cannot be reached", async () => {
    // Port 1 on localhost: nothing listens there, so the connection is refused.
    const client = postgres("postgres://opanel:opanel@127.0.0.1:1/opanel_test", {
      connect_timeout: 1,
    });
    const logError = vi.fn();

    try {
      const result = await checkHealth(drizzle({ client }), { logError });

      expect(result).toEqual({ status: "degraded", database: "down" });
      expect(logError).toHaveBeenCalledOnce();
    } finally {
      await client.end({ timeout: 1 });
    }
  });

  it("logs a failed check without the query or the error's message (WS-042)", async () => {
    const marker = "MARKER-hunter2-MARKER";
    const logError = vi.fn<(message: string) => void>();
    const failing: HealthProbeTarget = {
      transaction: (run) =>
        run({
          execute: () =>
            Promise.reject(
              Object.assign(new Error(`Failed query: select 1 -- ${marker}`), { code: "57P01" }),
            ),
        }),
    };

    const result = await checkHealth(failing, { logError });

    expect(result).toEqual({ status: "degraded", database: "down" });
    expect(logError).toHaveBeenCalledWith(
      "Health check failed: database unreachable (Error code=57P01)",
    );
  });

  it("a query held past the deadline is ended by the database (WS-245)", async () => {
    const db = getDb();
    const marker = `ws245_${randomUUID().replaceAll("-", "")}`;
    const dialect = new PgDialect();
    // The probe's own query, replaced on the same connection by one that holds it.
    const hold = (query: SQL): SQL =>
      dialect.sqlToQuery(query).sql === "select 1"
        ? sql.raw(`select pg_sleep(10) /* ${marker} */`)
        : query;
    const holding = {
      execute: (query: SQL) => db.execute(hold(query)),
      transaction: <T>(run: (tx: HealthProbeQueries) => Promise<T>) =>
        db.transaction((tx) => run({ execute: (query: SQL) => tx.execute(hold(query)) })),
    };
    // The marker is a parameter here, so this query's own text never matches it.
    const heldQueries = async (): Promise<number> => {
      const rows = await db.execute<{ held: number }>(
        sql`select count(*)::int as held from pg_stat_activity
            where state = 'active' and pid <> pg_backend_pid()
              and query like '%' || ${marker} || '%'`,
      );
      return rows[0]?.held ?? 0;
    };
    const waitFor = async (expected: number, withinMs: number): Promise<number> => {
      const until = Date.now() + withinMs;
      let held = await heldQueries();
      while (held !== expected && Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        held = await heldQueries();
      }
      return held;
    };
    const logError = vi.fn<(message: string) => void>();

    try {
      const probe = checkHealth(holding, { timeoutMs: 1000, logError });
      expect(await waitFor(1, 1000)).toBe(1);

      expect(await probe).toEqual({ status: "degraded", database: "down" });
      expect(logError).toHaveBeenCalledOnce();
      expect(await waitFor(0, 3000)).toBe(0);
    } finally {
      await db.execute(
        sql`select pg_cancel_backend(pid) from pg_stat_activity
            where pid <> pg_backend_pid() and query like '%' || ${marker} || '%'`,
      );
    }
  }, 10_000);

  it("leaves no statement timeout on the pooled connection after a probe (WS-245)", async () => {
    // One connection, so the query after the probe runs where the probe ran.
    const client = postgres(getEnv().DATABASE_URL, { max: 1 });
    const db = drizzle({ client });

    try {
      const before = await db.execute<{ timeout: string }>(
        sql`select current_setting('statement_timeout') as timeout`,
      );
      await expect(checkHealth(db, { timeoutMs: 1234 })).resolves.toEqual({
        status: "ok",
        database: "up",
      });
      const after = await db.execute<{ timeout: string }>(
        sql`select current_setting('statement_timeout') as timeout`,
      );

      expect(after[0]?.timeout).toBe(before[0]?.timeout);
      expect(after[0]?.timeout).not.toBe("1234ms");
    } finally {
      await client.end({ timeout: 1 });
    }
  });

  it("names a refused connection without the host, the user or the query", async () => {
    const client = postgres("postgres://opanel:opanel@127.0.0.1:1/opanel_test", {
      connect_timeout: 1,
    });
    const logError = vi.fn<(message: string) => void>();

    try {
      await checkHealth(drizzle({ client }), { logError });

      const line = logError.mock.calls[0]?.[0] ?? "";
      expect(line).toMatch(
        /^Health check failed: database unreachable \([A-Za-z]+( code=[A-Z0-9_]+)?\)$/,
      );
      expect(line).not.toContain("127.0.0.1");
      expect(line).not.toContain("opanel");
      expect(line).not.toContain("select");
    } finally {
      await client.end({ timeout: 1 });
    }
  });
});
