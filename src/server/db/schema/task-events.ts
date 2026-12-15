import { sql } from "drizzle-orm";
import { bigint, check, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { accounts } from "./accounts";
import { importedProjectIdentities } from "./imported-project-identities";
import { tasks } from "./tasks";

// A task's history (canonical doc 0003 section 9, WT-03 decision 13). Append-only: a
// trigger refuses updates and deletes (migration 0009).
export const taskEvents = pgTable(
  "task_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "restrict" }),
    // Null means "no authenticated actor"; never a default.
    importedActorId: uuid("imported_actor_id").references(() => importedProjectIdentities.id, {
      onDelete: "restrict",
    }),
    actorAccountId: uuid("actor_account_id").references(() => accounts.id, {
      onDelete: "restrict",
    }),
    type: text("type").notNull(),
    field: text("field"),
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "task_events_type_check",
      sql`${table.type} in ('created', 'field_changed', 'moved', 'deleted', 'restored', 'commented', 'reported_again', 'linked', 'unlinked', 'attachment_added', 'attachment_removed', 'reservation_acquired', 'reservation_taken_over', 'reservation_renewed', 'reservation_released')`,
    ),
    check(
      "task_events_one_actor",
      sql`num_nonnulls(${table.actorAccountId}, ${table.importedActorId}) <= 1`,
    ),
    index("task_events_task_idx").on(table.taskId, table.createdAt, table.id),
  ],
);
