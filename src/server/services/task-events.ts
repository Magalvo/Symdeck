import { sql } from "drizzle-orm";

import type { TaskHistoryField } from "@/lib/schemas/task-fields";
import type { Actor } from "@/server/auth/actor";
import type { Database } from "@/server/db/client";

export type TaskEventType =
  | "created"
  | "field_changed"
  | "moved"
  | "deleted"
  | "restored"
  | "commented"
  | "reported_again"
  | "linked"
  | "unlinked"
  | "attachment_added"
  | "attachment_removed"
  | "reservation_acquired"
  | "reservation_taken_over"
  | "reservation_renewed"
  | "reservation_released";

export interface TaskEvent {
  taskId: string;
  /** Who acted. `null` means "no authenticated actor" and must be written out. */
  actor: Actor | null;
  type: TaskEventType;
  /** The changed field, for `field_changed`: one of the catalogue's (WS-167). */
  field?: TaskHistoryField;
  oldValue?: unknown;
  newValue?: unknown;
  importedActorId?: string | null;
  importedAt?: string;
}

/**
 * Records events of tasks' history in one insert (canonical doc 0003 section 9, WS-030):
 * the one writer of the history (WS-167). Call it with the transaction that makes the
 * change, so the change and its events commit or roll back together. The table is
 * append-only; the events are recorded in the order given, their ids following it.
 *
 * The rows travel as one JSON parameter (WS-240), so any number of events fits the
 * driver's limit of 65 534 bound parameters.
 */
export async function recordTaskEvents(
  executor: Pick<Database, "execute">,
  events: readonly TaskEvent[],
): Promise<void> {
  if (events.length === 0) return;
  const rows = JSON.stringify(
    events.map((event) => ({
      task_id: event.taskId,
      actor_account_id: event.actor?.accountId ?? null,
      imported_actor_id: event.importedActorId ?? null,
      imported_at: event.importedAt ?? null,
      type: event.type,
      field: event.field ?? null,
      old_value: event.oldValue ?? null,
      new_value: event.newValue ?? null,
    })),
  );
  await executor.execute(sql`
    insert into task_events (task_id, actor_account_id, imported_actor_id, type, field, old_value, new_value, created_at)
    select v.task_id, v.actor_account_id, v.imported_actor_id, v.type, v.field, v.old_value, v.new_value,
      coalesce(v.imported_at, now())
    from rows from (
      jsonb_to_recordset(${rows}::jsonb) as (task_id uuid, actor_account_id uuid, imported_actor_id uuid, imported_at timestamptz,
        type text, field text, old_value jsonb, new_value jsonb)
    ) with ordinality as v(task_id, actor_account_id, imported_actor_id, imported_at, type, field, old_value, new_value, n)
    order by v.n`);
}

/** Records one event of a task's history, as `recordTaskEvents`. */
export async function recordTaskEvent(
  executor: Pick<Database, "execute">,
  event: TaskEvent,
): Promise<void> {
  await recordTaskEvents(executor, [event]);
}

/** A task's column and sprint, before or after a write. */
export interface TaskPlace {
  columnId: string | null;
  sprintId: string | null;
}

/**
 * The entries of a write that changes a task's place: `moved` when its column changes, then
 * `field_changed` on `sprintId` when its sprint does (canonical doc 0003 section 9). Pure.
 */
export function placeChangeEvents(
  actor: Actor | null,
  taskId: string,
  before: TaskPlace,
  after: TaskPlace,
): TaskEvent[] {
  return [
    ...(before.columnId === after.columnId
      ? []
      : [
          {
            taskId,
            actor,
            type: "moved" as const,
            oldValue: { columnId: before.columnId },
            newValue: { columnId: after.columnId },
          },
        ]),
    ...(before.sprintId === after.sprintId
      ? []
      : [
          {
            taskId,
            actor,
            type: "field_changed" as const,
            field: "sprintId" as const,
            oldValue: before.sprintId,
            newValue: after.sprintId,
          },
        ]),
  ];
}
