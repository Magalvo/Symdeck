import { sql } from "drizzle-orm";
import { z } from "zod";

import { EVENTS_CHANNEL, type ProjectEvent, projectEventSchema } from "@/lib/schemas/events";
import type { Database } from "@/server/db/client";

/** A server-only notification. The account ID is never sent over SSE. */
export const accessRevocationSchema = z.strictObject({
  type: z.literal("project.access_revoked"),
  projectId: z.uuid(),
  accountId: z.uuid(),
});

export async function publishAccessRevocation(
  tx: Pick<Database, "execute">,
  projectId: string,
  accountId: string,
): Promise<void> {
  const signal = accessRevocationSchema.parse({
    type: "project.access_revoked",
    projectId,
    accountId,
  });
  await tx.execute(sql`select pg_notify(${EVENTS_CHANNEL}, ${JSON.stringify(signal)})`);
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** What a service gives: the event without its `id` and `at`, which are added here. */
export type ProjectEventInput = DistributiveOmit<ProjectEvent, "id" | "at">;

/**
 * Announces a write (WS-045): sends the event on {@link EVENTS_CHANNEL} with `pg_notify`,
 * inside the caller's transaction. PostgreSQL delivers it when that transaction commits,
 * and never if it rolls back. Takes the transaction the write runs in, never the pool, so
 * an event cannot be sent apart from its write. A malformed event throws, failing the write.
 */
export async function publishEvent(
  tx: Pick<Database, "execute">,
  input: ProjectEventInput,
): Promise<void> {
  const event = projectEventSchema.parse({
    ...input,
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
  });
  await tx.execute(sql`select pg_notify(${EVENTS_CHANNEL}, ${JSON.stringify(event)})`);
}

/**
 * Publishes many events in one statement, in order (WS-107: deleting a label used by a
 * thousand tasks sends a `task.updated` for each). The payloads travel as one JSON array
 * parameter (WS-240), so any number of events fits the driver's limit of bound parameters.
 */
export async function publishEvents(
  tx: Pick<Database, "execute">,
  inputs: readonly ProjectEventInput[],
): Promise<void> {
  if (inputs.length === 0) return;
  const at = new Date().toISOString();
  const payloadsJson = JSON.stringify(
    inputs.map((input) =>
      JSON.stringify(projectEventSchema.parse({ ...input, id: crypto.randomUUID(), at })),
    ),
  );
  await tx.execute(sql`
    select pg_notify(${EVENTS_CHANNEL}, p.payload)
    from jsonb_array_elements_text(${payloadsJson}::jsonb) with ordinality as p(payload, n)
    order by p.n`);
}
