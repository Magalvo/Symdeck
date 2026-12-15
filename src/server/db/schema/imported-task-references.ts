import { sql } from "drizzle-orm";
import { check, foreignKey, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { importedProjectIdentities } from "./imported-project-identities";
import { tasks } from "./tasks";

export const importedTaskReferences = pgTable(
  "imported_task_references",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    taskId: uuid("task_id").notNull(),
    projectId: uuid("project_id").notNull(),
    type: text("type").notNull(),
    direction: text("direction").$type<"outgoing" | "incoming">().notNull(),
    otherTaskId: uuid("other_task_id").notNull(),
    otherTaskKey: text("other_task_key").notNull(),
    otherTaskTitle: text("other_task_title").notNull(),
    otherProjectId: uuid("other_project_id").notNull(),
    otherProjectKey: text("other_project_key").notNull(),
    importedCreatorId: uuid("imported_creator_id").references(() => importedProjectIdentities.id, {
      onDelete: "restrict",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      name: "imported_reference_task_project_fk",
      columns: [table.taskId, table.projectId],
      foreignColumns: [tasks.id, tasks.projectId],
    }),
    unique("imported_reference_identity_unique").on(
      table.taskId,
      table.type,
      table.direction,
      table.otherTaskId,
      table.otherProjectId,
    ),
    check(
      "imported_reference_direction_check",
      sql`${table.direction} in ('outgoing', 'incoming')`,
    ),
    check(
      "imported_reference_type_check",
      sql`${table.type} in ('blocks', 'duplicates', 'regression_of', 'relates_to')`,
    ),
  ],
);
