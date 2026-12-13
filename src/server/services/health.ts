import { type SQL, sql } from "drizzle-orm";

import type { HealthResponse } from "@/lib/schemas/health";
import { describeError } from "@/server/http/safe-error";

/** Runs the probe's statements, one after another, on one connection. */
export interface HealthProbeQueries {
  execute(query: SQL): PromiseLike<unknown>;
}

/** The one database capability the health check needs: a transaction. */
export interface HealthProbeTarget {
  transaction<T>(run: (tx: HealthProbeQueries) => Promise<T>): Promise<T>;
}

export interface CheckHealthOptions {
  /** How long to wait for the database before reporting it as down. */
  timeoutMs?: number;
  /** Receives a short description of a failed check. Never part of the response. */
  logError?: (message: string) => void;
}

const DEFAULT_TIMEOUT_MS = 2000;

class HealthCheckTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`no answer within ${String(timeoutMs)} ms`);
    this.name = "HealthCheckTimeoutError";
  }
}

/** A check's answer: up, or down with a description that is safe to log (WS-042). */
type Outcome = { up: true } | { up: false; failure: string };

/** The check each database target is waiting on, shared by the probes that arrive meanwhile. */
const inFlight = new WeakMap<HealthProbeTarget, Promise<Outcome>>();

async function probe(db: HealthProbeTarget, timeoutMs: number): Promise<Outcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new HealthCheckTimeoutError(timeoutMs));
    }, timeoutMs);
  });

  try {
    // The database ends the query at the deadline (WS-245): the timeout is local to this
    // transaction, so it never reaches another query on the pooled connection.
    const query = db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('statement_timeout', ${String(timeoutMs)}, true)`);
      await tx.execute(sql`select 1`);
    });
    await Promise.race([query, timeout]);
    return { up: true };
  } catch (error) {
    // Never the message: it can hold the query, the host or the user (WS-042).
    return { up: false, failure: describeError(error) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reports whether the database answers a trivial query in time. A probe that starts while
 * another is still waiting shares that one's answer, and so that one's deadline, rather than
 * sending another query. Never throws: every failure becomes a "degraded" result.
 */
export async function checkHealth(
  db: HealthProbeTarget,
  { timeoutMs = DEFAULT_TIMEOUT_MS, logError = console.error }: CheckHealthOptions = {},
): Promise<HealthResponse> {
  let check = inFlight.get(db);
  if (check === undefined) {
    check = probe(db, timeoutMs).finally(() => {
      inFlight.delete(db);
    });
    inFlight.set(db, check);
  }

  const outcome = await check;
  if (outcome.up) return { status: "ok", database: "up" };

  logError(`Health check failed: database unreachable (${outcome.failure})`);
  return { status: "degraded", database: "down" };
}
