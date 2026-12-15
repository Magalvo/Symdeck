import { sql } from "drizzle-orm";
import { check, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { accounts } from "./accounts";
import { tasks } from "./tasks";

export const workItemReservations = pgTable(
  "work_item_reservations",
  {
    repositoryId: text("repository_id").notNull(),
    workItemNumber: integer("work_item_number").notNull(),
    taskId: uuid("task_id")
      .notNull()
      .unique()
      .references(() => tasks.id, { onDelete: "restrict" }),
    accountId: uuid("account_id").references(() => accounts.id, { onDelete: "restrict" }),
    sessionId: uuid("session_id"),
    acquisitionId: uuid("acquisition_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.repositoryId, table.workItemNumber] }),
    check("work_item_reservations_number_check", sql`${table.workItemNumber} > 0`),
    check(
      "work_item_reservations_active_check",
      sql`num_nonnulls(${table.accountId}, ${table.sessionId}, ${table.acquisitionId}, ${table.expiresAt}) in (0, 4)`,
    ),
  ],
);
