import { sql } from "drizzle-orm";
import { check, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";

import { projects } from "./projects";

export const importedProjectIdentities = pgTable(
  "imported_project_identities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    sourceAccountId: uuid("source_account_id").notNull(),
    name: text("name").notNull(),
    kind: text("kind").$type<"human" | "agent">().notNull(),
  },
  (table) => [
    unique("imported_identity_source_unique").on(table.projectId, table.sourceAccountId),
    unique("imported_identity_kind_unique").on(table.id, table.kind),
    check("imported_identity_kind_check", sql`${table.kind} in ('human', 'agent')`),
  ],
);
