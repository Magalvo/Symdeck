import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { accounts } from "./accounts";
import { importedProjectIdentities } from "./imported-project-identities";
import { teams } from "./teams";

// A project and its board (canonical doc 0003, WT-03 decisions 2 to 4 and 7). Projects are
// never deleted, only archived. `next_task_number` gives task keys from WI-030 on.
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    visibility: text("visibility")
      .$type<"organization" | "restricted">()
      .notNull()
      .default("organization"),
    description: text("description").notNull().default(""),
    nextTaskNumber: integer("next_task_number").notNull().default(1),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    importedCreatorId: uuid("imported_creator_id").references(
      (): AnyPgColumn => importedProjectIdentities.id,
      { onDelete: "restrict" },
    ),
    createdBy: uuid("created_by").references(() => accounts.id, { onDelete: "set null" }),
    // Where a bug goes when no rule names a team for its layer (WT-06 decision 2). A team
    // named here cannot be deleted (`team_in_use`).
    triageTeamId: uuid("triage_team_id").references(() => teams.id, { onDelete: "restrict" }),
    // Whether the project works in sprints (WT-10 decision 4); written with sprints:manage.
    sprintsEnabled: boolean("sprints_enabled").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("projects_key_format", sql`${table.key} ~ '^[A-Z][A-Z0-9]{1,9}$'`),
    check("projects_visibility_check", sql`${table.visibility} in ('organization', 'restricted')`),
    check("projects_version_positive", sql`${table.version} >= 1`),
    index("projects_triage_team_idx").on(table.triageTeamId),
  ],
);

export const projectDirectGrants = pgTable(
  "project_direct_grants",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.accountId] }),
    index("project_direct_grants_account_idx").on(table.accountId),
  ],
);

export const projectTeamGrants = pgTable(
  "project_team_grants",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.teamId] }),
    index("project_team_grants_team_project_idx").on(table.teamId, table.projectId),
  ],
);
