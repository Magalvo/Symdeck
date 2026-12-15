import { and, eq, type SQL, sql } from "drizzle-orm";

import { positionsBetween } from "@/lib/position";
import type { AccountRef } from "@/lib/schemas/account-ref";
import type { PaginationQuery } from "@/lib/schemas/pagination";
import type { ProjectAccess, ProjectTeamGrantPage } from "@/lib/schemas/project-access";
import type {
  RecoverableProject,
  RecoverableProjectPage,
} from "@/lib/schemas/project-access-recovery";
import type {
  CreateProjectRequest,
  Project,
  ProjectPage,
  ProjectQuery,
  UpdateProjectRequest,
} from "@/lib/schemas/projects";
import type { TeamRef } from "@/lib/schemas/tasks";
import { type Actor, can, requirePermission, requireProjectAccess } from "@/server/auth/actor";
import { type Database, getDb } from "@/server/db/client";
import { columns, projectDirectGrants, projects, projectTeamGrants } from "@/server/db/schema";
import {
  conflict,
  forbidden,
  invalidRequest,
  notFound,
  projectArchived,
  projectKeyTaken,
  sprintActive,
  versionConflict,
} from "@/server/http/errors";
import { decodeNameCursor, encodeNameCursor } from "@/server/http/pagination";

import { lockAccount, lockAccountRoleChanges } from "./account-tokens";
import { hasPasswordCredential } from "./accounts";
import { type AuditExecutor, recordAudit } from "./audit";
import { publishAccessRevocation, publishEvent } from "./events";
import { startFirstSprint } from "./sprint-placement";

type Executor = Pick<Database, "execute">;

const ISO_MS = sql`'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The columns a new project starts with (canonical doc 0003 section 5, WT-03 decision 10). */
const DEFAULT_COLUMNS = [
  { name: "To do", category: "todo" },
  { name: "In progress", category: "in_progress" },
  { name: "Done", category: "done" },
] as const;

const PROJECT_COLUMNS = sql`
  p.id, p.key, p.name, p.description, p.sprints_enabled, p.version,
  to_char(p.archived_at at time zone 'utc', ${ISO_MS}) as archived_at,
  to_char(p.created_at at time zone 'utc', ${ISO_MS}) as created_at,
  to_char(p.updated_at at time zone 'utc', ${ISO_MS}) as updated_at`;

interface ProjectRow extends Record<string, unknown> {
  id: string;
  key: string;
  name: string;
  description: string;
  sprints_enabled: boolean;
  version: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    archivedAt: row.archived_at,
    sprintsEnabled: row.sprints_enabled,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** `p.id = ...` for a UUID, `p.key = ...` for a key (WS-028 section 3). */
function matches(ref: string): SQL {
  return UUID.test(ref) ? sql`p.id = ${ref}::uuid` : sql`p.key = ${ref}`;
}

function projectNotFound() {
  return notFound("There is no such project.");
}

async function findProject(
  executor: Executor,
  ref: string,
  lock: SQL = sql``,
): Promise<Project | undefined> {
  const [row] = await executor.execute<ProjectRow>(
    sql`select ${PROJECT_COLUMNS} from projects p where ${matches(ref)} ${lock}`,
  );
  return row === undefined ? undefined : toProject(row);
}

/**
 * For every write inside a project (WS-028 section 5): resolves the project by id or key,
 * locks its row until the transaction ends, so it cannot be archived in between, and refuses
 * an unknown (`404`), unreachable (`403`, WS-073) or archived (`409 project_archived`)
 * project, in that order.
 *
 * `shared` (the default, `for share`) lets writes run side by side. `exclusive` (`for no key
 * update`) makes writes that change the project's structure, such as its columns, run one at
 * a time; a statement that runs after the lock is granted sees what the previous holder
 * committed (WS-029). Neither blocks inserts that only reference the project.
 */
export async function lockWritableProject(
  executor: Executor,
  actor: Actor,
  ref: string,
  {
    mode = "shared",
    missing = projectNotFound(),
  }: {
    mode?: "shared" | "exclusive";
    missing?: ReturnType<typeof notFound>;
  } = {},
): Promise<{ id: string; key: string }> {
  const lock = mode === "exclusive" ? sql`for no key update` : sql`for share`;
  const project = await findProject(executor, ref, lock);
  if (!project) throw missing;
  await requireProjectReachability(executor, actor, project.id, missing);
  if (project.archivedAt !== null) throw projectArchived();
  return { id: project.id, key: project.key };
}

/**
 * The project's id and key, or undefined; for services that read inside a project. Refuses
 * a project the actor cannot reach (`403`, WS-073).
 */
export async function findProjectRef(
  executor: Executor,
  actor: Actor,
  ref: string,
  lock: SQL = sql``,
): Promise<{ id: string; key: string } | undefined> {
  const project = await findProject(executor, ref, lock);
  if (project === undefined) return undefined;
  await requireProjectReachability(executor, actor, project.id);
  return { id: project.id, key: project.key };
}

/**
 * Takes the next task number of a writable project (WT-03 decision 3, WS-030 section 3).
 * The update locks the project's row until the transaction ends, so task creations in one
 * project run one at a time. Refuses an unknown (`404`), unreachable (`403`, WS-073) or
 * archived (`409`) project. Call it inside a transaction only: a refusal after the claim
 * relies on the rollback to give the number back.
 */
export async function claimTaskNumber(
  executor: Executor,
  actor: Actor,
  ref: string,
): Promise<{ id: string; key: string; number: number }> {
  const [claimed] = await executor.execute<{ id: string; key: string; number: number }>(sql`
    update projects p set next_task_number = p.next_task_number + 1
    where ${matches(ref)} and p.archived_at is null
    returning p.id, p.key, p.next_task_number - 1 as number`);
  if (claimed) {
    await requireProjectReachability(executor, actor, claimed.id);
    return claimed;
  }

  const project = await findProject(executor, ref);
  if (!project) throw projectNotFound();
  await requireProjectReachability(executor, actor, project.id);
  throw projectArchived();
}

/** The one access rule: also decides which Managers count for access recovery (WS-208). */
function visibleToAccount(accountId: SQL): SQL {
  return sql`(p.visibility = 'organization' or exists (
    select 1 from project_direct_grants g
    where g.project_id = p.id and g.account_id = ${accountId}
  ) or exists (
    select 1 from project_team_grants g
    join team_members m on m.team_id = g.team_id
    where g.project_id = p.id and m.account_id = ${accountId}
  ))`;
}

/** Filter the projects aliased as p before returning or aggregating project data. */
export function reachableBy(actor: Actor): SQL {
  const visible = visibleToAccount(sql`${actor.accountId}::uuid`);
  if (actor.projectIds === null) return sql`and ${visible}`;
  if (actor.projectIds.size === 0) return sql`and false`;
  const ids = [...actor.projectIds].map((id) => sql`${id}::uuid`);
  return sql`and ${visible} and p.id in (${sql.join(ids, sql`, `)})`;
}

/** Keep undisclosed projects indistinguishable from missing projects. */
export async function requireProjectReachability(
  executor: Executor,
  actor: Actor,
  projectId: string,
  missing = projectNotFound(),
): Promise<void> {
  const [visible] = await executor.execute(
    sql`select 1 from projects p where p.id = ${projectId}::uuid
        and ${visibleToAccount(sql`${actor.accountId}::uuid`)}`,
  );
  if (!visible) throw missing;
  requireProjectAccess(actor, projectId);
}

function afterProjectCursor(encoded: string | undefined): SQL {
  if (encoded === undefined) return sql``;
  const cursor = decodeNameCursor(encoded);
  return sql`and (lower(p.name) collate "C", p.id) > (lower(${cursor.name}::text) collate "C", ${cursor.id}::uuid)`;
}

export async function listProjects(
  actor: Actor,
  query: ProjectQuery,
  db: Database = getDb(),
): Promise<ProjectPage> {
  requirePermission(actor, "projects:read");

  const archived =
    query.archived === "true" ? sql`p.archived_at is not null` : sql`p.archived_at is null`;
  const rows = await db.execute<ProjectRow>(sql`
    select ${PROJECT_COLUMNS} from projects p
    where ${archived} ${reachableBy(actor)} ${afterProjectCursor(query.cursor)}
    order by lower(p.name) collate "C", p.id
    limit ${query.limit + 1}`);

  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map(toProject),
    nextCursor:
      rows.length > query.limit && last ? encodeNameCursor({ name: last.name, id: last.id }) : null,
  };
}

function requireRecoveryAdmin(actor: Actor): void {
  requirePermission(actor, "accounts:manage");
  if (actor.kind !== "human" || actor.role !== "admin") throw forbidden();
}

// Account predicates below use the a alias, and project predicates use p.
const ELIGIBLE_MANAGER = sql`a.kind = 'human' and a.role = 'manager' and a.disabled_at is null
  and ${hasPasswordCredential(sql`a.id`)}`;
const NO_AUTHORIZED_MANAGER = sql`not exists (
  select 1 from accounts a where ${ELIGIBLE_MANAGER} and ${visibleToAccount(sql`a.id`)}
)`;

export async function listRecoverableProjects(
  actor: Actor,
  query: PaginationQuery,
  db: Database = getDb(),
): Promise<RecoverableProjectPage> {
  requireRecoveryAdmin(actor);
  const rows = await db.execute<RecoverableProject>(sql`
    select p.id, p.key, p.name from projects p
    where p.visibility = 'restricted' and ${NO_AUTHORIZED_MANAGER} ${afterProjectCursor(query.cursor)}
    order by lower(p.name) collate "C", p.id
    limit ${query.limit + 1}`);
  const items = rows.slice(0, query.limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > query.limit && last ? encodeNameCursor({ name: last.name, id: last.id }) : null,
  };
}

export async function getProject(
  actor: Actor,
  ref: string,
  db: Database = getDb(),
): Promise<Project> {
  requirePermission(actor, "projects:read");
  const project = await findProject(db, ref);
  if (!project) throw projectNotFound();
  await requireProjectReachability(db, actor, project.id);
  return project;
}

export async function createProject(
  actor: Actor,
  input: CreateProjectRequest,
  db: Database = getDb(),
): Promise<Project> {
  requirePermission(actor, "projects:manage");

  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(projects)
      .values({
        key: input.key,
        name: input.name,
        description: input.description ?? "",
        visibility: input.visibility ?? "organization",
        createdBy: actor.accountId,
      })
      .onConflictDoNothing({ target: projects.key })
      .returning({ id: projects.id });
    if (!row) throw projectKeyTaken();

    if (input.visibility === "restricted") {
      const recipients = [
        ...new Set([
          actor.accountId,
          ...(input.directGrantAccountIds ?? []).map((id) => id.toLowerCase()),
        ]),
      ];
      await grantProjectAccess(tx, actor, row.id, recipients, "directGrantAccountIds");
    }

    const positions = positionsBetween(null, null, DEFAULT_COLUMNS.length);
    await tx.insert(columns).values(
      DEFAULT_COLUMNS.map((column, index) => ({
        projectId: row.id,
        name: column.name,
        category: column.category,
        position: positions[index] ?? "",
      })),
    );

    await recordAudit(tx, {
      actor,
      action: "project.created",
      entity: "project",
      entityId: row.id,
      data: { key: input.key, name: input.name },
    });

    const project = await findProject(tx, row.id);
    if (!project) throw projectNotFound();
    return project;
  });
}

export async function grantProjectAccess(
  tx: Pick<Database, "execute" | "insert">,
  actor: Actor,
  projectId: string,
  recipients: readonly string[],
  field: string,
): Promise<AccountRef[]> {
  const ids = recipients.map((id) => sql`${id}::uuid`);
  const eligible = await tx.execute<AccountRef>(sql`
    select id, name, kind from accounts
    where id in (${sql.join(ids, sql`, `)}) and disabled_at is null`);
  if (eligible.length !== recipients.length) {
    throw invalidRequest([{ path: field, message: "Select active accounts." }]);
  }
  const granted = await tx
    .insert(projectDirectGrants)
    .values(recipients.map((accountId) => ({ projectId, accountId })))
    .onConflictDoNothing()
    .returning({ accountId: projectDirectGrants.accountId });
  for (const { accountId } of granted) {
    await recordAudit(tx, {
      actor,
      action: "project.access_granted",
      entity: "project",
      entityId: projectId,
      data: { accountId },
    });
  }
  return [...eligible];
}

async function projectForGrantManagement(executor: Executor, actor: Actor, ref: string, lock: SQL) {
  requirePermission(actor, "projects:manage");
  if (actor.kind !== "human") throw forbidden();
  const [project] = await executor.execute<{
    id: string;
    version: number;
    visibility: ProjectAccess["visibility"];
  }>(sql`
    select p.id, p.version, p.visibility from projects p where ${matches(ref)} ${lock}`);
  if (!project) throw projectNotFound();
  await requireProjectReachability(executor, actor, project.id);
  return project;
}

export async function getProjectAccess(
  actor: Actor,
  ref: string,
  db: Database = getDb(),
): Promise<ProjectAccess> {
  return db.transaction(async (tx) => {
    const project = await projectForGrantManagement(tx, actor, ref, sql`for share`);
    const directGrants = await tx.execute<AccountRef>(sql`
      select a.id, a.name, a.kind from project_direct_grants g
      join accounts a on a.id = g.account_id
      where g.project_id = ${project.id}::uuid
      order by lower(a.name) collate "C", a.id`);
    return { visibility: project.visibility, directGrants: [...directGrants] };
  });
}

async function lockRestrictedProjectForGrants(executor: Executor, actor: Actor, ref: string) {
  const project = await projectForGrantManagement(executor, actor, ref, sql`for no key update`);
  if (project.visibility !== "restricted") {
    throw invalidRequest([
      { path: "projectId", message: "Project grants require restricted visibility." },
    ]);
  }
  return project;
}

export async function grantDirectProjectAccess(
  actor: Actor,
  ref: string,
  accountId: string,
  db: Database = getDb(),
): Promise<AccountRef> {
  return db.transaction(async (tx) => {
    const project = await lockRestrictedProjectForGrants(tx, actor, ref);
    const [account] = await grantProjectAccess(tx, actor, project.id, [accountId], "accountId");
    if (!account) throw new Error("The granted account was not returned.");
    return account;
  });
}

export async function revokeDirectProjectAccess(
  actor: Actor,
  ref: string,
  accountId: string,
  db: Database = getDb(),
): Promise<void> {
  await db.transaction(async (tx) => {
    const project = await lockRestrictedProjectForGrants(tx, actor, ref);
    const [revoked] = await tx
      .delete(projectDirectGrants)
      .where(
        and(
          eq(projectDirectGrants.projectId, project.id),
          eq(projectDirectGrants.accountId, accountId),
        ),
      )
      .returning({ accountId: projectDirectGrants.accountId });
    if (!revoked) return;
    await recordAudit(tx, {
      actor,
      action: "project.access_revoked",
      entity: "project",
      entityId: project.id,
      data: { accountId: revoked.accountId },
    });
    await publishLostAccessForAccount(tx, [project.id], revoked.accountId);
  });
}

export async function recoverProjectAccess(
  actor: Actor,
  ref: string,
  accountId: string,
  db: Database = getDb(),
): Promise<void> {
  requireRecoveryAdmin(actor);
  await db.transaction(async (tx) => {
    await lockAccountRoleChanges(tx);
    await lockAccount(tx, accountId);
    const [project] = await tx.execute<{ id: string }>(sql`
      select p.id from projects p
      where ${matches(ref)} and p.visibility = 'restricted'
      for no key update`);
    if (!project) throw projectNotFound();

    // With the project locked, a separate statement sees any grant written by the previous holder.
    const [recoverable] = await tx.execute(sql`
      select 1 from projects p where p.id = ${project.id}::uuid and ${NO_AUTHORIZED_MANAGER}`);
    if (!recoverable) throw conflict("The project already has an authorized Manager.");

    const [recipient] = await tx.execute(sql`
      select 1 from accounts a where a.id = ${accountId}::uuid and ${ELIGIBLE_MANAGER}`);
    if (!recipient) {
      throw invalidRequest([
        { path: "accountId", message: "Select an active Manager who can sign in." },
      ]);
    }

    await grantProjectAccess(tx, actor, project.id, [accountId], "accountId");
    await recordAudit(tx, {
      actor,
      action: "project.access_recovered",
      entity: "project",
      entityId: project.id,
      data: { accountId },
    });
  });
}

export async function listProjectTeamGrants(
  actor: Actor,
  ref: string,
  query: PaginationQuery,
  db: Database = getDb(),
): Promise<ProjectTeamGrantPage> {
  const cursor = query.cursor === undefined ? undefined : decodeNameCursor(query.cursor);
  const after = cursor
    ? sql`and (lower(t.name) collate "C", t.id) >
          (lower(${cursor.name}::text) collate "C", ${cursor.id}::uuid)`
    : sql``;
  return db.transaction(async (tx) => {
    const project = await projectForGrantManagement(tx, actor, ref, sql`for share`);
    const rows = await tx.execute<TeamRef>(sql`
      select t.id, t.name from project_team_grants g
      join teams t on t.id = g.team_id
      where g.project_id = ${project.id}::uuid ${after}
      order by lower(t.name) collate "C", t.id
      limit ${query.limit + 1}`);
    const items = rows.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > query.limit && last ? encodeNameCursor(last) : null,
    };
  });
}

async function lockTeamForProjectGrant(executor: Executor, actor: Actor, teamId: string) {
  requirePermission(actor, "projects:manage");
  if (actor.kind !== "human") throw forbidden();
  // Take the team lock before the project lock, as membership changes do.
  const [team] = await executor.execute<TeamRef>(
    sql`select id, name from teams where id = ${teamId}::uuid for no key update`,
  );
  return team;
}

export async function grantProjectTeamAccess(
  actor: Actor,
  ref: string,
  teamId: string,
  db: Pick<Database, "transaction"> = getDb(),
): Promise<TeamRef> {
  return db.transaction(async (tx) => {
    const team = await lockTeamForProjectGrant(tx, actor, teamId);
    const project = await lockRestrictedProjectForGrants(tx, actor, ref);
    if (!team) throw invalidRequest([{ path: "teamId", message: "There is no such team." }]);

    const [grant] = await tx
      .insert(projectTeamGrants)
      .values({ projectId: project.id, teamId })
      .onConflictDoNothing()
      .returning({ teamId: projectTeamGrants.teamId });
    if (grant) {
      await recordAudit(tx, {
        actor,
        action: "project.team_access_granted",
        entity: "project",
        entityId: project.id,
        data: { teamId },
      });
    }
    return team;
  });
}

export async function revokeProjectTeamAccess(
  actor: Actor,
  ref: string,
  teamId: string,
  db: Database = getDb(),
): Promise<void> {
  await db.transaction(async (tx) => {
    const team = await lockTeamForProjectGrant(tx, actor, teamId);
    const project = await lockRestrictedProjectForGrants(tx, actor, ref);
    if (!team) return;
    const [revoked] = await tx
      .delete(projectTeamGrants)
      .where(and(eq(projectTeamGrants.projectId, project.id), eq(projectTeamGrants.teamId, teamId)))
      .returning({ teamId: projectTeamGrants.teamId });
    if (!revoked) return;
    await recordTeamGrantRevocation(tx, actor, project.id, teamId);
    await publishLostAccessForTeam(tx, [project.id], teamId);
  });
}

/** Call with the team row already locked. Serialize membership changes with project writes. */
export async function lockProjectsGrantedToTeam(tx: Executor, teamId: string): Promise<string[]> {
  const rows = await tx.execute<{ id: string }>(sql`
    select p.id from projects p
    join project_team_grants g on g.project_id = p.id
    where g.team_id = ${teamId}::uuid
    order by p.id
    for no key update of p`);
  return rows.map(({ id }) => id);
}

async function publishLostProjectAccess(
  tx: Executor,
  projectIds: readonly string[],
  affectedAccounts: SQL,
): Promise<void> {
  if (projectIds.length === 0) return;
  const ids = projectIds.map((id) => sql`${id}::uuid`);
  const losses = await tx.execute<{ projectId: string; accountId: string }>(sql`
    select p.id as "projectId", affected.account_id as "accountId"
    from projects p cross join (${affectedAccounts}) as affected(account_id)
    where p.id in (${sql.join(ids, sql`, `)})
      and not ${visibleToAccount(sql`affected.account_id`)}
    order by p.id, affected.account_id`);
  for (const { projectId, accountId } of losses) {
    await publishAccessRevocation(tx, projectId, accountId);
  }
}

/** Call after removing the account's access path, with the affected projects locked. */
export async function publishLostAccessForAccount(
  tx: Executor,
  projectIds: readonly string[],
  accountId: string,
): Promise<void> {
  await publishLostProjectAccess(tx, projectIds, sql`values (${accountId}::uuid)`);
}

async function publishLostAccessForTeam(
  tx: Executor,
  projectIds: readonly string[],
  teamId: string,
): Promise<void> {
  await publishLostProjectAccess(
    tx,
    projectIds,
    sql`select account_id from team_members where team_id = ${teamId}::uuid`,
  );
}

async function recordTeamGrantRevocation(
  tx: AuditExecutor,
  actor: Actor,
  projectId: string,
  teamId: string,
): Promise<void> {
  await recordAudit(tx, {
    actor,
    action: "project.team_access_revoked",
    entity: "project",
    entityId: projectId,
    data: { teamId },
  });
}

/** Called under the team lock before deleting the team and its memberships. */
export async function revokeProjectGrantsForTeamDeletion(
  tx: Pick<Database, "execute" | "delete" | "insert">,
  actor: Actor,
  teamId: string,
): Promise<void> {
  const projectIds = await lockProjectsGrantedToTeam(tx, teamId);
  if (projectIds.length === 0) return;
  await tx.delete(projectTeamGrants).where(eq(projectTeamGrants.teamId, teamId));
  for (const projectId of projectIds) {
    await recordTeamGrantRevocation(tx, actor, projectId, teamId);
  }
  await publishLostAccessForTeam(tx, projectIds, teamId);
}

export async function updateProject(
  actor: Actor,
  ref: string,
  input: UpdateProjectRequest,
  db: Database = getDb(),
): Promise<Project> {
  // Each field needs its own permission (doc 0003 section 3, WS-140 section 4).
  const needed = [
    ...(input.name !== undefined || input.description !== undefined
      ? (["projects:manage"] as const)
      : []),
    ...(input.sprintsEnabled === undefined ? [] : (["sprints:manage"] as const)),
  ];
  if (needed.length === 0 || !needed.every((permission) => can(actor, permission))) {
    throw forbidden();
  }

  return db.transaction(async (tx) => {
    const before = await findProject(tx, ref, sql`for no key update`);
    if (!before) throw projectNotFound();
    await requireProjectReachability(tx, actor, before.id);

    const name = input.name ?? before.name;
    const description = input.description ?? before.description;
    const sprintsEnabled = input.sprintsEnabled ?? before.sprintsEnabled;
    const [updated] = await tx.execute<ProjectRow>(sql`
      update projects p
      set name = ${name}, description = ${description}, sprints_enabled = ${sprintsEnabled},
          version = p.version + 1, updated_at = now()
      where p.id = ${before.id} and p.version = ${input.version} and p.archived_at is null
      returning ${PROJECT_COLUMNS}`);

    if (!updated) {
      const current = await findProject(tx, before.id);
      if (!current) throw projectNotFound();
      if (current.archivedAt !== null) throw projectArchived();
      throw versionConflict(current);
    }

    // The update holds the project's row, so no sprint can start in between (WS-140).
    if (!sprintsEnabled) {
      const [active] = await tx.execute(
        sql`select 1 from sprints where project_id = ${before.id} and state = 'active'`,
      );
      if (active) throw sprintActive();
    } else if (!before.sprintsEnabled) {
      // Tasks on the board become "Sprint 1", so nothing disappears (WS-142 section 6).
      await startFirstSprint(tx, actor, before.id);
    }

    const changed = [
      ...(name === before.name ? [] : ["name"]),
      ...(description === before.description ? [] : ["description"]),
      ...(sprintsEnabled === before.sprintsEnabled ? [] : ["sprintsEnabled"]),
    ];
    if (changed.length > 0) {
      await recordAudit(tx, {
        actor,
        action: "project.updated",
        entity: "project",
        entityId: before.id,
        data: { changed },
      });
    }
    await publishProjectChanged(tx, actor, updated);
    return toProject(updated);
  });
}

/** Announces a change to a project, with its version after the write (WS-045). */
export async function publishProjectChanged(
  executor: Executor,
  actor: Actor,
  project: { id: string; version: number },
): Promise<void> {
  await publishEvent(executor, {
    type: "project.changed",
    entity: "project",
    projectId: project.id,
    entityId: project.id,
    version: project.version,
    actorAccountId: actor.accountId,
  });
}

/** Archives (`archived` true) or unarchives a project. Idempotent: no change, no audit entry. */
async function setArchived(
  actor: Actor,
  ref: string,
  archived: boolean,
  db: Database,
): Promise<Project> {
  requirePermission(actor, "projects:manage");

  return db.transaction(async (tx) => {
    // `for update` waits for writes in flight, which hold `for share` (lockWritableProject).
    const project = await findProject(tx, ref, sql`for update`);
    if (!project) throw projectNotFound();
    await requireProjectReachability(tx, actor, project.id);
    if ((project.archivedAt !== null) === archived) return project;

    const [updated] = await tx.execute<ProjectRow>(sql`
      update projects p
      set archived_at = ${archived ? sql`now()` : sql`null`},
          version = p.version + 1, updated_at = now()
      where p.id = ${project.id}
      returning ${PROJECT_COLUMNS}`);
    if (!updated) throw projectNotFound();

    await recordAudit(tx, {
      actor,
      action: archived ? "project.archived" : "project.unarchived",
      entity: "project",
      entityId: project.id,
      data: { key: project.key },
    });
    await publishProjectChanged(tx, actor, updated);
    return toProject(updated);
  });
}

export async function archiveProject(
  actor: Actor,
  ref: string,
  db: Database = getDb(),
): Promise<Project> {
  return setArchived(actor, ref, true, db);
}

export async function unarchiveProject(
  actor: Actor,
  ref: string,
  db: Database = getDb(),
): Promise<Project> {
  return setArchived(actor, ref, false, db);
}
