import { sql } from "drizzle-orm";
import {
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { accounts } from "./accounts";
import { importedProjectIdentities } from "./imported-project-identities";
import { tasks } from "./tasks";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
export const taskAttachments = pgTable(
  "task_attachments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    taskId: uuid("task_id").notNull(),
    projectId: uuid("project_id").notNull(),
    filename: text("filename").notNull(),
    mediaType: text("media_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    bytes: bytea("bytes").notNull(),
    importedUploaderId: uuid("imported_uploader_id").references(
      () => importedProjectIdentities.id,
      { onDelete: "restrict" },
    ),
    uploaderAccountId: uuid("uploader_account_id").references(() => accounts.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "task_attachments_task_project_fk",
      columns: [table.taskId, table.projectId],
      foreignColumns: [tasks.id, tasks.projectId],
    }),
    check(
      "task_attachments_uploader_present",
      sql`num_nonnulls(${table.uploaderAccountId}, ${table.importedUploaderId}) = 1`,
    ),
    index("task_attachments_task_idx").on(table.taskId, table.createdAt, table.id),
    index("task_attachments_project_idx").on(table.projectId),
    check(
      "task_attachments_size_matches_bytes",
      sql`${table.sizeBytes} > 0 and ${table.sizeBytes} = octet_length(${table.bytes})`,
    ),
  ],
);
