import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import { positionBetween } from "@/lib/position";
import type { AccountKind } from "@/lib/schemas/account-ref";
import type { Severity } from "@/lib/schemas/bug-reports";
import type { ColumnCategory } from "@/lib/schemas/columns";
import { calendarDateSchema } from "@/lib/schemas/dates";
import type { LabelRef } from "@/lib/schemas/labels";
import type { SprintState } from "@/lib/schemas/sprints";
import { TASK_FIELD_NAMES, TASK_FIELDS } from "@/lib/schemas/task-fields";
import {
  type AllTasksQuery,
  type BacklogQuery,
  type CreateTaskRequest,
  type MoveTaskRequest,
  type Priority,
  type Task,
  type TaskLink,
  type TaskListItem,
  type TaskListItemPage,
  type TaskListQuery,
  type TaskPage,
  type TaskSortField,
  type TaskSummary,
  type TaskType,
  type UpdateTaskRequest,
} from "@/lib/schemas/tasks";
import { type Actor, canDeleteTask, requirePermission } from "@/server/auth/actor";
import { type Database, getDb } from "@/server/db/client";
import { taskLabels, tasks } from "@/server/db/schema";
import {
  forbidden,
  hasSubtasks,
  invalidRequest,
  notFound,
  versionConflict,
} from "@/server/http/errors";
import {
  cursorInstantSchema,
  decodeBacklogCursor,
  decodeBoardCursor,
  decodeTaskListCursor,
  encodeBacklogCursor,
  encodeBoardCursor,
  encodeTaskListCursor,
} from "@/server/http/pagination";

import { type ProjectEventInput, publishEvent, publishEvents } from "./events";
import { isPerson } from "./people";
import {
  claimTaskNumber,
  findProjectRef,
  lockWritableProject,
  reachableBy,
  requireProjectReachability,
} from "./projects";
import {
  lockFirstColumn,
  lockSprintContext,
  type PlacedTask,
  placeFor,
  type Placement,
  recordPlaceChange,
  type SprintContext,
  sprintsEnabled,
} from "./sprint-placement";
import {
  checkCreate,
  checkUpdate,
  decideCreate,
  decideUpdate,
  MAX_SUBTASKS,
  type NamedLabel,
  NOT_A_COLUMN,
} from "./task-change";
import { recordTaskEvent, recordTaskEvents } from "./task-events";
import { taskFilterWhere } from "./task-filter";
import { findWorkItemHolder } from "./work-item-holder";

type Executor = Pick<Database, "execute">;
/** An executor that can also record history (`recordTaskEvent` inserts). */
type Writer = Executor & Pick<Database, "insert">;

const ISO_MS = sql`'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;
/** Sorts after every position key (base-62, compared byte by byte): the backlog's place. */
const BACKLOG_COLUMN_POSITION = "~";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Every column of a task's API shape, plus the two positions for the board cursor. A task
 * in the backlog has no column (WS-101), so the join on columns is a left join. Lists leave
 * the description out: their answer has none, and it can be 50 000 characters (WS-122).
 */
function taskSelect(extra: SQL = sql``, { description = false } = {}): SQL {
  return sql`
  select ${extra} t.id, t.number, p.key as project_key, p.name as project_name,
    c.name as column_name, c.category as column_category, t.project_id, t.type, t.title,
    ${description ? sql`t.description,` : sql``}
    t.column_id, t.assignee_team_id, t.assignee_account_id, t.epic_id,
    e.title as epic_title,
    t.sprint_id, sp.name as sprint_name, sp.state as sprint_state,
    t.parent_task_id, pt.number as parent_number, pt.title as parent_title,
    sc.done as subtasks_done, sc.total as subtasks_total,
    tm.name as team_name,
    a.name as assignee_name, a.disabled_at is null as assignee_active,
    coalesce(r.id, ir.id) as reporter_id, coalesce(r.name, ir.name) as reporter_name,
    coalesce(r.kind, ir.kind) as reporter_kind, t.reporter_account_id, ir.id is not null as reporter_historical,
    t.severity, t.fingerprint, t.occurrences,
    to_char(t.last_reported_at at time zone 'utc', ${ISO_MS}) as last_reported_at,
    t.priority, to_char(t.due_date, 'YYYY-MM-DD') as due_date,
    -- numeric comes back as a string; every value it holds is exact in a float8 (WS-139).
    t.story_points::float8 as story_points,
    coalesce((
      select json_agg(json_build_object('id', l.id, 'name', l.name, 'colour', l.colour)
                      order by lower(l.name), l.id)
      from task_labels tl join labels l on l.id = tl.label_id
      where tl.task_id = t.id), '[]'::json) as labels,
    t.version, c.position as column_position, t.position,
    to_char(t.deleted_at at time zone 'utc', ${ISO_MS}) as deleted_at,
    to_char(t.created_at at time zone 'utc', ${ISO_MS}) as created_at,
    to_char(t.updated_at at time zone 'utc', ${ISO_MS}) as updated_at
  from tasks t
  join projects p on p.id = t.project_id
  left join columns c on c.id = t.column_id
  left join accounts r on r.id = t.reporter_account_id
  left join imported_project_identities ir on ir.id = t.imported_reporter_id
  left join teams tm on tm.id = t.assignee_team_id
  left join accounts a on a.id = t.assignee_account_id
  left join epics e on e.id = t.epic_id
  left join sprints sp on sp.id = t.sprint_id
  left join tasks pt on pt.id = t.parent_task_id
  left join lateral (
    -- A parent's progress (WS-133 section 6), read through tasks_parent_idx.
    select count(*)::int as total, (count(*) filter (where sc_c.category = 'done'))::int as done
    from tasks st left join columns sc_c on sc_c.id = st.column_id
    where st.parent_task_id = t.id and st.deleted_at is null
  ) sc on true`;
}

/** One task, with its description. */
const TASK_SELECT = taskSelect(sql``, { description: true });
/** A list's tasks, without (WS-122). */
const SUMMARY_SELECT = taskSelect();

/** A row of `SUMMARY_SELECT`: what a list reads. */
interface SummaryRow extends Record<string, unknown> {
  id: string;
  number: number;
  project_key: string;
  project_name: string;
  column_name: string | null;
  column_category: ColumnCategory | null;
  project_id: string;
  type: TaskType;
  title: string;
  column_id: string | null;
  assignee_team_id: string | null;
  assignee_account_id: string | null;
  epic_id: string | null;
  epic_title: string | null;
  sprint_id: string | null;
  sprint_name: string | null;
  sprint_state: SprintState | null;
  parent_task_id: string | null;
  parent_number: number | null;
  parent_title: string | null;
  subtasks_done: number;
  subtasks_total: number;
  team_name: string | null;
  assignee_name: string | null;
  assignee_active: boolean | null;
  reporter_id: string;
  reporter_name: string;
  reporter_kind: AccountKind;
  reporter_account_id: string | null;
  reporter_historical: boolean;
  severity: Severity | null;
  fingerprint: string | null;
  occurrences: number;
  last_reported_at: string | null;
  priority: Priority;
  due_date: string | null;
  story_points: number | null;
  labels: LabelRef[];
  version: number;
  column_position: string | null;
  position: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/** A row of `TASK_SELECT`: one task. */
interface TaskRow extends SummaryRow {
  description: string;
}

function toSummary(row: SummaryRow): TaskSummary {
  return {
    id: row.id,
    key: `${row.project_key}-${String(row.number)}`,
    number: row.number,
    projectId: row.project_id,
    type: row.type,
    title: row.title,
    columnId: row.column_id,
    assigneeTeam:
      row.assignee_team_id === null
        ? null
        : { id: row.assignee_team_id, name: row.team_name ?? "" },
    assignee:
      row.assignee_account_id === null
        ? null
        : {
            id: row.assignee_account_id,
            name: row.assignee_name ?? "",
            active: row.assignee_active ?? false,
          },
    epic: row.epic_id === null ? null : { id: row.epic_id, title: row.epic_title ?? "" },
    // A sub-task is in its parent's project, so the parent's key has the same prefix.
    parent:
      row.parent_task_id === null
        ? null
        : {
            id: row.parent_task_id,
            key: `${row.project_key}-${String(row.parent_number)}`,
            title: row.parent_title ?? "",
          },
    sprint:
      row.sprint_id === null
        ? null
        : { id: row.sprint_id, name: row.sprint_name ?? "", state: row.sprint_state ?? "planned" },
    reporter: {
      id: row.reporter_id,
      name: row.reporter_name,
      kind: row.reporter_kind,
      ...(row.reporter_historical ? { historical: true as const } : {}),
    },
    severity: row.severity,
    fingerprint: row.fingerprint,
    occurrences: row.occurrences,
    lastReportedAt: row.last_reported_at,
    priority: row.priority,
    dueDate: row.due_date,
    storyPoints: row.story_points,
    labels: row.labels,
    subtasks:
      row.subtasks_total === 0 ? null : { done: row.subtasks_done, total: row.subtasks_total },
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function toListItem(row: SummaryRow): TaskListItem {
  return {
    ...toSummary(row),
    project: { id: row.project_id, key: row.project_key, name: row.project_name },
    column:
      row.column_id === null || row.column_name === null || row.column_category === null
        ? null
        : { id: row.column_id, name: row.column_name, category: row.column_category },
  };
}

function toTask(row: TaskRow, links: TaskLink[], subtaskList: TaskSummary[]): Task {
  return {
    ...toSummary(row),
    description: row.description,
    links,
    subtaskList,
    workItemReservation: null,
    externalReferences: [],
  };
}

/** A parent's live sub-tasks: in board order, then the backlog in rank order (WS-133). */
async function loadSubtasks(executor: Executor, taskId: string): Promise<TaskSummary[]> {
  const rows = await executor.execute<SummaryRow>(sql`
    ${SUMMARY_SELECT}
    where t.parent_task_id = ${taskId} and t.deleted_at is null
    order by coalesce(c.position, ${BACKLOG_COLUMN_POSITION}) collate "C", t.position, t.id`);
  return rows.map(toSummary);
}

/**
 * A task's links, read from its side (WS-090, WS-134): both directions, `relates_to`
 * always `outgoing`, leaving out deleted tasks and tasks in projects the actor cannot reach.
 */
async function loadLinks(executor: Executor, actor: Actor, taskId: string): Promise<TaskLink[]> {
  const rows = await executor.execute<{
    type: TaskLink["type"];
    direction: TaskLink["direction"];
    id: string;
    key: string;
    title: string;
  }>(sql`
    select l.type, l.direction, t.id, p.key || '-' || t.number as key, t.title
    from (
      select type, 'outgoing' as direction, to_task_id as other
      from task_links where from_task_id = ${taskId}
      union all
      select type, case when type = 'relates_to' then 'outgoing' else 'incoming' end,
        from_task_id as other
      from task_links where to_task_id = ${taskId}
    ) l
    join tasks t on t.id = l.other and t.deleted_at is null
    join projects p on p.id = t.project_id
    where true ${reachableBy(actor)}
    order by l.type, l.direction desc, t.number`);
  return rows.map((row) => ({
    type: row.type,
    direction: row.direction,
    task: { id: row.id, key: row.key, title: row.title },
  }));
}

async function loadExternalReferences(executor: Executor, taskId: string) {
  return executor.execute<NonNullable<Task["externalReferences"]>[number]>(sql`
    select type, direction, other_task_key as "otherTaskKey",
      other_task_title as "otherTaskTitle", other_project_key as "otherProjectKey"
    from imported_task_references where task_id = ${taskId}
    order by created_at, id`);
}

/** A task's full answer: its row, the links the actor may see, and its sub-tasks. */
async function withLinks(executor: Executor, actor: Actor, row: TaskRow): Promise<Task> {
  return {
    ...toTask(row, await loadLinks(executor, actor, row.id), await loadSubtasks(executor, row.id)),
    workItemReservation: await findWorkItemHolder(executor, row.id),
    externalReferences: await loadExternalReferences(executor, row.id),
  };
}

/** A live task's full answer, as `getTask` gives it, for services that change it (WS-134). */
export async function answerTask(executor: Executor, actor: Actor, id: string): Promise<Task> {
  const row = await findTask(executor, id);
  if (!row) throw taskNotFound();
  return withLinks(executor, actor, row);
}

function taskNotFound() {
  return notFound("There is no such task.");
}

function fieldError(path: string, message: string) {
  return invalidRequest([{ path, message }], "The request body is not valid.");
}

/** `t.id = ...` for a UUID; project key and number for a task key such as `OPA-12`. */
export function matchesTask(ref: string): SQL {
  if (UUID.test(ref)) return sql`t.id = ${ref}::uuid`;
  const dash = ref.lastIndexOf("-");
  return sql`p.key = ${ref.slice(0, dash)} and t.number = ${Number(ref.slice(dash + 1))}`;
}

/** A task that is not deleted, or undefined. `lock` locks the task row (`for update of t`). */
async function findTask(
  executor: Executor,
  ref: string,
  { lock = sql``, actor }: { lock?: SQL; actor?: Actor } = {},
): Promise<TaskRow | undefined> {
  const [row] = await executor.execute<TaskRow>(
    sql`${TASK_SELECT} where ${matchesTask(ref)} and t.deleted_at is null
      ${actor ? reachableBy(actor) : sql``} ${lock}`,
  );
  return row;
}

/**
 * The id and project of a task that is not deleted, or undefined; for services that work on
 * a task's children, such as comments (WS-034). `lock` as for `findTask`.
 */
export async function findLiveTask(
  executor: Executor,
  ref: string,
  lock: SQL = sql``,
): Promise<{ id: string; projectId: string; version: number } | undefined> {
  const row = await findTask(executor, ref, { lock });
  return row && { id: row.id, projectId: row.project_id, version: row.version };
}

/** Like `findTask`, deleted or not: only restoring looks at deleted tasks by id or key. */
async function findAnyTask(
  executor: Executor,
  ref: string,
  lock: SQL = sql``,
): Promise<TaskRow | undefined> {
  const [row] = await executor.execute<TaskRow>(
    sql`${TASK_SELECT} where ${matchesTask(ref)} ${lock}`,
  );
  return row;
}

/** Whether the team exists. */
async function teamExists(executor: Executor, teamId: string): Promise<boolean> {
  const [team] = await executor.execute(sql`select 1 from teams where id = ${teamId}`);
  return team !== undefined;
}

/** Whether the epic belongs to the project (WS-033); open and closed epics both do. */
async function epicInProject(
  executor: Executor,
  epicId: string,
  projectId: string,
): Promise<boolean> {
  const [epic] = await executor.execute(
    sql`select 1 from epics where id = ${epicId} and project_id = ${projectId}`,
  );
  return epic !== undefined;
}

/** The account if it is a person, and whether it is active (WS-026); `null` if not. */
async function personOf(
  executor: Executor,
  accountId: string,
): Promise<{ active: boolean } | null> {
  const [person] = await executor.execute<{ active: boolean }>(sql`
    select a.disabled_at is null as active from accounts a
    where a.id = ${accountId} and ${isPerson("a")}`);
  return person ?? null;
}

/** How many live sub-tasks a task has. */
async function liveSubtasks(executor: Executor, taskId: string): Promise<number> {
  const [row] = await executor.execute<{ count: number }>(sql`
    select count(*)::int as count from tasks
    where parent_task_id = ${taskId} and deleted_at is null`);
  return row?.count ?? 0;
}

/** Locks task rows `for update`, in id order, so two writes never wait on each other. */
async function lockTasks(executor: Executor, ids: readonly string[]): Promise<void> {
  const unique = [...new Set(ids)].sort();
  if (unique.length === 0) return;
  await executor.execute(sql`
    select id from tasks where id in (${sql.join(
      unique.map((id) => sql`${id}::uuid`),
      sql`, `,
    )}) order by id for update`);
}

/** The id of a live task by id or key, without a lock; for locking rows in order first. */
async function liveTaskId(
  executor: Executor,
  actor: Actor,
  ref: string,
): Promise<string | undefined> {
  return (await findTask(executor, ref, { actor }))?.id;
}

/**
 * Sends `task.updated` for each live parent among `ids` (WS-133 section 7): its sub-tasks
 * changed, so a board refreshes its progress. The parent's version does not change.
 */
async function announceParents(
  executor: Executor,
  actor: Actor,
  ids: readonly (string | null)[],
): Promise<void> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))];
  if (unique.length === 0) return;
  const parents = await executor.execute<{ id: string; project_id: string; version: number }>(sql`
    select id, project_id, version from tasks
    where deleted_at is null and id in (${sql.join(
      unique.map((id) => sql`${id}::uuid`),
      sql`, `,
    )})
    order by id`);
  await publishEvents(
    executor,
    parents.map((parent) => taskEvent("task.updated", parent, actor)),
  );
}

/**
 * Gives a parent's live sub-tasks its new epic (WT-09 decision 2, WS-133 section 4): each
 * gets a new version, a history entry by the same actor and its `task.updated`.
 */
async function syncSubtaskEpics(
  executor: Writer,
  actor: Actor,
  parentId: string,
  epicId: string | null,
): Promise<void> {
  const changed = await executor.execute<{
    id: string;
    project_id: string;
    version: number;
    old_epic_id: string | null;
  }>(sql`
    update tasks st set epic_id = ${epicId}, version = st.version + 1, updated_at = now()
    from tasks old
    where old.id = st.id and st.parent_task_id = ${parentId} and st.deleted_at is null
      and st.epic_id is distinct from ${epicId}
    returning st.id, st.project_id, st.version, old.epic_id as old_epic_id`);
  for (const child of changed) {
    await recordTaskEvent(executor, {
      taskId: child.id,
      actor,
      type: "field_changed",
      field: "epicId",
      oldValue: child.old_epic_id,
      newValue: epicId,
    });
  }
  await publishEvents(
    executor,
    changed.map((child) => taskEvent("task.updated", child, actor)),
  );
}

/** A task as `placeFor` sees it, with the parent it has after the write, if any. */
function placed(row: TaskRow, parent?: TaskRow): PlacedTask {
  return {
    sprintId: row.sprint_id,
    sprintState: row.sprint_state,
    columnId: row.column_id,
    position: row.position,
    parent: parent && { sprintId: parent.sprint_id, sprintState: parent.sprint_state },
  };
}

/**
 * Gives a parent's live sub-tasks its new sprint (WT-10 decision 9, WS-141 section 7), each
 * placed by the rule: a new version, its history entries and `task.updated`, or
 * `task.moved` when its column changes.
 */
async function syncSubtaskSprints(
  executor: Writer,
  actor: Actor,
  context: SprintContext,
  parentId: string,
  sprintId: string | null,
): Promise<void> {
  const ids = await executor.execute<{ id: string }>(sql`
    select id from tasks
    where parent_task_id = ${parentId} and deleted_at is null
      and sprint_id is distinct from ${sprintId}`);
  await lockTasks(
    executor,
    ids.map((row) => row.id),
  );
  const subtasks = await executor.execute<TaskRow>(sql`
    ${TASK_SELECT}
    where t.parent_task_id = ${parentId} and t.deleted_at is null
      and t.sprint_id is distinct from ${sprintId}
    order by coalesce(c.position, ${BACKLOG_COLUMN_POSITION}) collate "C", t.position, t.id`);
  const events: ProjectEventInput[] = [];
  for (const subtask of subtasks) {
    const place = await placeFor(executor, context, placed(subtask), {
      kind: "sprint",
      sprintId,
    });
    const [row] = await executor.execute<{ version: number }>(sql`
      update tasks set sprint_id = ${place.sprintId}, column_id = ${place.columnId},
        position = ${place.position ?? subtask.position}, version = version + 1, updated_at = now()
      where id = ${subtask.id}
      returning version`);
    await recordPlaceChange(
      executor,
      actor,
      subtask.id,
      { columnId: subtask.column_id, sprintId: subtask.sprint_id },
      place,
    );
    events.push(
      taskEvent(
        place.columnId === subtask.column_id ? "task.updated" : "task.moved",
        { ...subtask, version: row?.version ?? subtask.version },
        actor,
      ),
    );
  }
  await publishEvents(executor, events);
}

export async function getTask(actor: Actor, ref: string, db: Database = getDb()): Promise<Task> {
  requirePermission(actor, "tasks:read");
  const row = await findTask(db, ref);
  if (!row) throw taskNotFound();
  await requireProjectReachability(db, actor, row.project_id, notFound("There is no such task."));
  return withLinks(db, actor, row);
}

export async function listTasks(
  actor: Actor,
  projectRef: string,
  query: TaskListQuery,
  db: Database = getDb(),
): Promise<TaskPage> {
  requirePermission(actor, "tasks:read");
  // Only Managers and Admins see deleted tasks (WT-03 decision 11).
  const deleted = query.deleted === "true";
  if (deleted) requirePermission(actor, "tasks:delete_any");
  const project = await findProjectRef(db, actor, projectRef);
  if (!project) throw notFound("There is no such project.");

  const filtered = await taskFilterWhere(db, query, { actor, projectIds: [project.id] });
  // Only the deleted list shows backlog tasks, after every column's: `~` sorts after every
  // byte of a position key, so the board cursor keeps its shape (WS-101 section 5).
  const columnOrder = sql`coalesce(c.position, ${BACKLOG_COLUMN_POSITION}) collate "C"`;
  // `reverse` reads the same order from its end (WS-200 section 3).
  const reverse = query.order === "reverse";
  const after =
    query.cursor === undefined
      ? sql``
      : (() => {
          const cursor = decodeBoardCursor(query.cursor, reverse);
          return sql`and (${columnOrder}, t.position, t.id) ${reverse ? sql`<` : sql`>`}
            (${cursor.columnPosition}::text collate "C", ${cursor.position}::text collate "C", ${cursor.id}::uuid)`;
        })();
  const direction = reverse ? sql`desc` : sql`asc`;
  // In a project with sprints, the board is the active sprint (WT-10 decision 5).
  const board = (await sprintsEnabled(db, project.id))
    ? sql`and t.sprint_id = (select s.id from sprints s
          where s.project_id = ${project.id} and s.state = 'active')`
    : sql``;
  const live = deleted
    ? sql`t.deleted_at is not null`
    : sql`t.deleted_at is null and t.column_id is not null ${board}`;

  const rows = await db.execute<SummaryRow>(sql`
    ${SUMMARY_SELECT}
    where t.project_id = ${project.id} and ${live}
      ${filtered} ${after}
    order by ${columnOrder} ${direction}, t.position ${direction}, t.id ${direction}
    limit ${query.limit + 1}`);

  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map(toSummary),
    nextCursor:
      rows.length > query.limit && last
        ? encodeBoardCursor({
            columnPosition: last.column_position ?? BACKLOG_COLUMN_POSITION,
            position: last.position,
            id: last.id,
            ...(reverse ? { reverse } : {}),
          })
        : null,
  };
}

/**
 * The project's backlog (WS-101): its live tasks with no column, in backlog order, with a
 * keyset cursor on position and id.
 */
export async function listBacklog(
  actor: Actor,
  projectRef: string,
  query: BacklogQuery,
  db: Database = getDb(),
): Promise<TaskPage> {
  requirePermission(actor, "tasks:read");
  const project = await findProjectRef(db, actor, projectRef);
  if (!project) throw notFound("There is no such project.");
  const filtered = await taskFilterWhere(db, query, { actor, projectIds: [project.id] });

  const after =
    query.cursor === undefined
      ? sql``
      : (() => {
          const cursor = decodeBacklogCursor(query.cursor);
          return sql`and (t.position, t.id) > (${cursor.position}::text collate "C", ${cursor.id}::uuid)`;
        })();

  const rows = await db.execute<SummaryRow>(sql`
    ${SUMMARY_SELECT}
    where t.project_id = ${project.id} and t.column_id is null and t.deleted_at is null
      ${filtered} ${after}
    order by t.position, t.id
    limit ${query.limit + 1}`);

  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map(toSummary),
    nextCursor:
      rows.length > query.limit && last
        ? encodeBacklogCursor({ position: last.position, id: last.id })
        : null,
  };
}

const ISO_US = sql`'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;
const PRIORITY_RANK = sql`(case t.priority when 'none' then 0 when 'low' then 1
  when 'medium' then 2 when 'high' then 3 else 4 end)`;
const NO_DUE_DATE = sql`date '0001-01-01'`;

/** One key of an order (WS-118 section 5): what to order by, as text, and back. */
interface SortKey {
  expression: SQL;
  text: SQL;
  cast: SQL;
  /**
   * What a value read back from a cursor must be, so a bad one is a `400` before it reaches
   * the cast (WS-118 deviation 2); dates must be real ones (WS-121).
   */
  value: z.ZodType<string>;
  /** The due date's "has none" key keeps tasks with no date last both ways. */
  alwaysAscending?: true;
}

function timestampKey(column: SQL): SortKey {
  return {
    expression: column,
    text: sql`to_char(${column} at time zone 'utc', ${ISO_US})`,
    cast: sql`::timestamptz`,
    value: cursorInstantSchema,
  };
}

const SORT_KEYS: Record<TaskSortField, SortKey[]> = {
  key: [
    {
      expression: sql`p.key collate "C"`,
      text: sql`p.key`,
      cast: sql`::text collate "C"`,
      value: z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/),
    },
    {
      expression: sql`t.number`,
      text: sql`t.number::text`,
      cast: sql`::int`,
      value: z.string().regex(/^\d{1,9}$/),
    },
  ],
  title: [
    {
      expression: sql`lower(t.title) collate "C"`,
      text: sql`lower(t.title)`,
      cast: sql`::text collate "C"`,
      value: z.string().regex(/^[\s\S]{1,800}$/),
    },
  ],
  priority: [
    {
      expression: PRIORITY_RANK,
      text: sql`${PRIORITY_RANK}::text`,
      cast: sql`::int`,
      value: z.string().regex(/^[0-4]$/),
    },
  ],
  dueDate: [
    {
      expression: sql`(t.due_date is null)`,
      text: sql`(t.due_date is null)::text`,
      cast: sql`::boolean`,
      value: z.string().regex(/^(true|false)$/),
      alwaysAscending: true,
    },
    {
      expression: sql`coalesce(t.due_date, ${NO_DUE_DATE})`,
      text: sql`to_char(coalesce(t.due_date, ${NO_DUE_DATE}), 'YYYY-MM-DD')`,
      cast: sql`::date`,
      value: calendarDateSchema,
    },
  ],
  storyPoints: [
    {
      expression: sql`(t.story_points is null)`,
      text: sql`(t.story_points is null)::text`,
      cast: sql`::boolean`,
      value: z.string().regex(/^(true|false)$/),
      alwaysAscending: true,
    },
    {
      expression: sql`coalesce(t.story_points, 0)`,
      text: sql`coalesce(t.story_points, 0)::text`,
      cast: sql`::numeric`,
      value: z.string().regex(/^\d{1,3}(\.\d)?$/),
    },
  ],
  created: [timestampKey(sql`t.created_at`)],
  updated: [timestampKey(sql`t.updated_at`)],
};

/** The rows after a cursor, in an order whose last key is the id, in the sort's direction. */
function afterCursor(keys: SortKey[], descending: boolean, values: string[], id: string): SQL {
  const ors: SQL[] = [];
  for (let index = 0; index <= keys.length; index += 1) {
    const ands: SQL[] = [];
    for (let before = 0; before < index; before += 1) {
      const key = keys[before];
      if (key) ands.push(sql`${key.expression} = ${values[before]}${key.cast}`);
    }
    const key = keys[index];
    if (key) {
      const down = descending && key.alwaysAscending !== true;
      ands.push(
        down
          ? sql`${key.expression} < ${values[index]}${key.cast}`
          : sql`${key.expression} > ${values[index]}${key.cast}`,
      );
    } else {
      ands.push(descending ? sql`t.id < ${id}::uuid` : sql`t.id > ${id}::uuid`);
    }
    ors.push(sql`(${sql.join(ands, sql` and `)})`);
  }
  return sql`and (${sql.join(ors, sql` or `)})`;
}

/**
 * The live tasks of every project the actor may read, or of the projects named, in the
 * order `sort` gives, with a keyset cursor (WS-118). The restriction is in the query, so
 * a restricted agent's pages are full.
 */
export async function listAllTasks(
  actor: Actor,
  query: AllTasksQuery,
  db: Database = getDb(),
): Promise<TaskListItemPage> {
  requirePermission(actor, "tasks:read");
  let projectIds: string[] | null = null;
  if (query.projectId !== undefined) {
    projectIds = [];
    for (const ref of query.projectId) {
      const project = await findProjectRef(db, actor, ref);
      if (!project) throw notFound("There is no such project.");
      projectIds.push(project.id);
    }
  }
  const scope =
    projectIds === null
      ? sql`p.archived_at is null ${reachableBy(actor)}`
      : sql`t.project_id in (${sql.join(
          [...new Set(projectIds)].map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`;
  const filtered = await taskFilterWhere(db, query, { actor, projectIds });

  const descending = query.sort.startsWith("-");
  const field = query.sort.replace(/^-/, "") as TaskSortField;
  const keys = SORT_KEYS[field];
  let after = sql``;
  if (query.cursor !== undefined) {
    const cursor = decodeTaskListCursor(query.cursor, query.sort, keys.length);
    if (!keys.every((key, index) => key.value.safeParse(cursor.values[index] ?? "").success)) {
      throw invalidRequest(
        [{ path: "cursor", message: "Invalid cursor." }],
        "The query string is not valid.",
      );
    }
    after = afterCursor(keys, descending, cursor.values, cursor.id);
  }
  const order = sql.join(
    [
      ...keys.map((key) =>
        descending && key.alwaysAscending !== true
          ? sql`${key.expression} desc`
          : sql`${key.expression}`,
      ),
      descending ? sql`t.id desc` : sql`t.id`,
    ],
    sql`, `,
  );
  const sortValues = sql`array[${sql.join(
    keys.map((key) => key.text),
    sql`, `,
  )}] as sort_values,`;

  const rows = await db.execute<SummaryRow & { sort_values: string[] }>(sql`
    ${taskSelect(sortValues)}
    where t.deleted_at is null and ${scope} ${filtered} ${after}
    order by ${order}
    limit ${query.limit + 1}`);

  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map(toListItem),
    nextCursor:
      rows.length > query.limit && last
        ? encodeTaskListCursor({ sort: query.sort, values: last.sort_values, id: last.id })
        : null,
  };
}

type TaskEventType =
  "task.created" | "task.updated" | "task.moved" | "task.deleted" | "task.restored";

/** The event that announces a write to a task, with its version after the write (WS-045). */
function taskEvent(
  type: TaskEventType,
  task: { id: string; project_id: string; version: number },
  actor: Actor,
): ProjectEventInput {
  return {
    type,
    entity: "task",
    projectId: task.project_id,
    entityId: task.id,
    version: task.version,
    actorAccountId: actor.accountId,
  };
}

/** The tasks of one column, or of the project's backlog when `columnId` is null (WS-101). */
function placeOf(projectId: string, columnId: string | null): SQL {
  return columnId === null
    ? sql`project_id = ${projectId} and column_id is null`
    : sql`column_id = ${columnId}`;
}

/**
 * The project's labels among `ids`, by name. Label deletions lock the project exclusively
 * and task writes hold its shared lock, so none can vanish before the transaction ends.
 */
async function labelsAmong(
  executor: Executor,
  projectId: string,
  ids: readonly string[],
): Promise<NamedLabel[]> {
  if (ids.length === 0) return [];
  const rows = await executor.execute<{ id: string; name: string }>(sql`
    select id, name from labels
    where project_id = ${projectId}
      and id in (${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
    order by lower(name), id`);
  return rows.map((row) => ({ id: row.id, name: row.name }));
}

/** Replaces the task's labels with `labels`. */
async function setLabels(
  executor: Executor & Pick<Database, "insert">,
  taskId: string,
  labels: readonly NamedLabel[],
): Promise<void> {
  await executor.execute(sql`delete from task_labels where task_id = ${taskId}`);
  if (labels.length > 0) {
    await executor
      .insert(taskLabels)
      .values(labels.map((label) => ({ taskId, labelId: label.id })));
  }
}

export async function createTask(
  actor: Actor,
  projectRef: string,
  input: CreateTaskRequest,
  db: Pick<Database, "transaction"> = getDb(),
): Promise<Task> {
  requirePermission(actor, "tasks:write");
  // Applying labels is a labels permission too (doc 0003 section 3, WT-07 decision 10).
  if (input.labelIds !== undefined) requirePermission(actor, "labels:write");

  return db.transaction(async (tx) => {
    // Locks the project: creations in it run one at a time (WS-030 section 3).
    const project = await claimTaskNumber(tx, actor, projectRef);

    const enabled = await sprintsEnabled(tx, project.id);
    // Locks the column: creations and moves into it run one at a time (WS-031 section 3).
    // The backlog has no row of its own: the project row, locked above, guards it (WS-101).
    // In a project with sprints a task goes to the backlog unless a column is given
    // (WT-10 decision 5), or to the first column with the active sprint.
    let column: string | null | undefined = null;
    if (input.columnId !== null && (input.columnId !== undefined || !enabled)) {
      const [found] = await tx.execute<{ id: string }>(
        input.columnId === undefined
          ? sql`select id from columns where project_id = ${project.id}
                order by position limit 1 for no key update`
          : sql`select id from columns where id = ${input.columnId} and project_id = ${project.id}
                for no key update`,
      );
      column = found?.id;
    } else if (enabled && (input.sprintId !== undefined || input.parentId !== undefined)) {
      await lockFirstColumn(tx, project.id);
    }
    const context = await lockSprintContext(tx, project.id, enabled);
    // The parent's row is locked before it is read (WS-133 section 3).
    let parentRow: TaskRow | undefined;
    if (input.parentId !== undefined) {
      const parentId = await liveTaskId(tx, actor, input.parentId);
      if (parentId !== undefined) await lockTasks(tx, [parentId]);
      parentRow = await findTask(tx, input.parentId, { actor });
    }

    // The rules are the task-change module's (WS-169); the service reads their facts.
    const checked = checkCreate(input, {
      projectId: project.id,
      sprintsEnabled: enabled,
      activeSprintId: context.activeSprintId,
      column,
      teamExists:
        input.assigneeTeamId === undefined ? undefined : await teamExists(tx, input.assigneeTeamId),
      person:
        input.assigneeAccountId === undefined
          ? undefined
          : await personOf(tx, input.assigneeAccountId),
      parent: parentRow,
      parentSubtasks: parentRow === undefined ? undefined : await liveSubtasks(tx, parentRow.id),
      epicInProject:
        input.epicId === undefined || input.parentId !== undefined
          ? undefined
          : await epicInProject(tx, input.epicId, project.id),
      labels:
        input.labelIds === undefined
          ? undefined
          : await labelsAmong(tx, project.id, input.labelIds),
    });
    if (checked.kind === "refused") throw checked.problem;
    // The parent the module accepted, as the full row placement and the insert read.
    const parent = checked.parent === undefined ? undefined : parentRow;
    const { labels } = checked;

    const place = await placeFor(
      tx,
      context,
      {
        sprintId: parent?.sprint_id ?? null,
        sprintState: parent?.sprint_state ?? null,
        columnId: null,
        position: null,
        parent: parent && { sprintId: parent.sprint_id, sprintState: parent.sprint_state },
      },
      checked.wanted,
    );
    const decided = decideCreate(input, { parent, placement: place });
    if (decided.kind === "refused") throw decided.problem;
    const { values } = decided;
    // Deleted tasks keep their place, so they count here too.
    const [last] =
      place.position === undefined
        ? await tx.execute<{ position: string }>(
            sql`select position from tasks where ${placeOf(project.id, place.columnId)}
                order by position desc limit 1`,
          )
        : [];
    const { type } = values;
    const [row] = await tx
      .insert(tasks)
      .values({
        projectId: project.id,
        number: project.number,
        type,
        title: values.title,
        description: values.description,
        columnId: place.columnId,
        sprintId: values.sprintId,
        position: place.position ?? positionBetween(last?.position ?? null, null),
        assigneeTeamId: values.assigneeTeamId,
        assigneeAccountId: values.assigneeAccountId,
        epicId: values.epicId,
        parentTaskId: values.parentId,
        severity: values.severity,
        priority: values.priority,
        dueDate: values.dueDate,
        storyPoints: values.storyPoints,
        reporterAccountId: actor.accountId,
      })
      .returning({ id: tasks.id });
    if (!row) throw taskNotFound();
    if (labels !== undefined) await setLabels(tx, row.id, labels);

    const key = `${project.key}-${String(project.number)}`;
    await recordTaskEvent(tx, {
      taskId: row.id,
      actor,
      type: "created",
      newValue: {
        key,
        type,
        title: input.title,
        columnId: place.columnId,
        ...(place.sprintId === null ? {} : { sprintId: place.sprintId }),
        ...(input.severity === undefined ? {} : { severity: input.severity }),
        ...(input.priority === undefined ? {} : { priority: input.priority }),
        ...(input.dueDate === undefined ? {} : { dueDate: input.dueDate }),
        ...(labels === undefined ? {} : { labels }),
        ...(parent === undefined ? {} : { parentId: parent.id }),
      },
    });

    const created = await findTask(tx, row.id);
    if (!created) throw taskNotFound();
    await publishEvent(tx, taskEvent("task.created", created, actor));
    await announceParents(tx, actor, [created.parent_task_id]);
    return toTask(created, [], []);
  });
}

export async function updateTask(
  actor: Actor,
  ref: string,
  input: UpdateTaskRequest,
  db: Database = getDb(),
): Promise<Task> {
  requirePermission(actor, "tasks:write");
  if (input.labelIds !== undefined) requirePermission(actor, "labels:write");

  return db.transaction(async (tx) => {
    const found = await findTask(tx, ref);
    if (!found) throw taskNotFound();
    // A sprint or a new parent may move the task to the backlog: its order is the project
    // row's to guard (WS-101), and the first column's, where the active sprint starts.
    const mayMove = input.sprintId !== undefined || (input.parentId ?? null) !== null;
    await lockWritableProject(tx, actor, found.project_id, {
      mode: mayMove ? "exclusive" : "shared",
      missing: taskNotFound(),
    });
    const enabled = await sprintsEnabled(tx, found.project_id);
    if (enabled && mayMove) await lockFirstColumn(tx, found.project_id);
    const context = await lockSprintContext(tx, found.project_id, enabled);
    // A new parent's row is locked with the task's, in id order (WS-133 section 3).
    const newParentId =
      input.parentId === undefined || input.parentId === null
        ? undefined
        : await liveTaskId(tx, actor, input.parentId);
    await lockTasks(tx, [found.id, ...(newParentId === undefined ? [] : [newParentId])]);
    const before = await findTask(tx, found.id, { lock: sql`for update of t` });
    if (!before) throw taskNotFound();

    // The rules are the task-change module's (WS-168); the service reads their facts.
    const parentRef = input.parentId === undefined ? before.parent_task_id : input.parentId;
    const parentRow = parentRef === null ? undefined : await findTask(tx, parentRef, { actor });
    const checked = checkUpdate(before, input, {
      sprintsEnabled: enabled,
      parent: parentRow,
      subtasks:
        typeof input.parentId === "string" && parentRow !== undefined
          ? {
              ofTask: await liveSubtasks(tx, before.id),
              ofParent: await liveSubtasks(tx, parentRow.id),
            }
          : undefined,
    });
    if (checked.kind === "stale") throw versionConflict(await withLinks(tx, actor, before));
    if (checked.kind === "refused") throw checked.problem;
    const parent = checked.parent === undefined ? undefined : parentRow;

    const place: Placement =
      checked.wanted === undefined
        ? { sprintId: before.sprint_id, columnId: before.column_id, position: before.position }
        : await placeFor(tx, context, placed(before, parent), checked.wanted);

    const change = decideUpdate(before, input, {
      actor,
      parent,
      placement: place,
      teamExists:
        typeof input.assigneeTeamId === "string"
          ? await teamExists(tx, input.assigneeTeamId)
          : undefined,
      person:
        typeof input.assigneeAccountId === "string"
          ? await personOf(tx, input.assigneeAccountId)
          : undefined,
      epicInProject:
        typeof input.epicId === "string"
          ? await epicInProject(tx, input.epicId, before.project_id)
          : undefined,
      labels:
        input.labelIds === undefined
          ? undefined
          : await labelsAmong(tx, before.project_id, input.labelIds),
    });
    if (change.kind === "refused") throw change.problem;
    const after = change.values;
    if (change.labels !== undefined) await setLabels(tx, before.id, change.labels);

    // The catalogue's columns, then the place (WS-167).
    const fieldColumns = TASK_FIELD_NAMES.map(
      (name) => sql`${sql.identifier(TASK_FIELDS[name].column)} = ${after[name]}`,
    );
    await tx.execute(sql`
      update tasks set ${sql.join(fieldColumns, sql`, `)},
        column_id = ${place.columnId}, position = ${place.position ?? before.position},
        version = version + 1, updated_at = now()
      where id = ${before.id}`);
    await recordTaskEvents(tx, change.history);
    const columnChanged = place.columnId !== before.column_id;

    // A parent's sub-tasks follow its epic (WS-133 section 4) and its sprint (WS-141).
    if (after.epicId !== before.epic_id) await syncSubtaskEpics(tx, actor, before.id, after.epicId);
    if (place.sprintId !== before.sprint_id) {
      await syncSubtaskSprints(tx, actor, context, before.id, place.sprintId);
    }

    const updated = await findTask(tx, before.id);
    if (!updated) throw taskNotFound();
    await publishEvent(
      tx,
      taskEvent(columnChanged ? "task.moved" : "task.updated", updated, actor),
    );
    if (after.parentId !== before.parent_task_id) {
      await announceParents(tx, actor, [before.parent_task_id, after.parentId]);
    } else if (columnChanged) {
      await announceParents(tx, actor, [after.parentId]);
    }
    return withLinks(tx, actor, updated);
  });
}

/**
 * Moves a task to the end of a column, or right after or right before a task of it
 * (WS-031). Locks, in order: the project (shared), the target column, the task. Moves and
 * creations into one column therefore run one at a time, and the neighbours read here are
 * the ones committed. Records a `moved` event only when the column changes.
 */
export async function moveTask(
  actor: Actor,
  ref: string,
  input: MoveTaskRequest,
  db: Database = getDb(),
): Promise<Task> {
  requirePermission(actor, "tasks:write");

  return db.transaction(async (tx) => {
    const found = await findTask(tx, ref);
    if (!found) throw taskNotFound();
    // A move into the backlog locks the project row, which guards the backlog's order as a
    // column's row guards its own (WS-101 section 2).
    const toBacklog = input.columnId === null;
    await lockWritableProject(tx, actor, found.project_id, {
      mode: toBacklog ? "exclusive" : "shared",
      missing: taskNotFound(),
    });
    const enabled = await sprintsEnabled(tx, found.project_id);

    // The target column, and in a project with sprints the first one, where sub-tasks
    // joining the active sprint go: locked in id order.
    const [first] = enabled
      ? await tx.execute<{ id: string }>(sql`
          select id from columns where project_id = ${found.project_id}
          order by position limit 1`)
      : [];
    const columnIds = [
      ...new Set([
        ...(input.columnId === null ? [] : [input.columnId]),
        ...(first ? [first.id] : []),
      ]),
    ];
    if (columnIds.length > 0) {
      const locked = await tx.execute<{ id: string }>(sql`
        select id from columns
        where project_id = ${found.project_id} and id in (${sql.join(
          columnIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
        order by id for no key update`);
      if (input.columnId !== null && !locked.some((column) => column.id === input.columnId)) {
        throw fieldError("columnId", NOT_A_COLUMN);
      }
    }
    const context = await lockSprintContext(tx, found.project_id, enabled);

    const before = await findTask(tx, found.id, { lock: sql`for update of t` });
    if (!before) throw taskNotFound();
    if (before.version !== input.version) throw versionConflict(await withLinks(tx, actor, before));
    const parent =
      before.parent_task_id === null ? undefined : await findTask(tx, before.parent_task_id);
    const place = await placeFor(
      tx,
      context,
      placed(before, parent),
      input.columnId === null
        ? { kind: "backlog", sprintId: input.sprintId }
        : { kind: "column", columnId: input.columnId },
    );

    // Neighbours are read over every task of the column, deleted or not (deleted tasks keep
    // their place), leaving the moved task out. Positions compare byte by byte (A2).
    const others = sql`${placeOf(before.project_id, input.columnId)} and id <> ${before.id}`;
    let previous: string | null;
    let next: string | null;
    const anchorField = input.afterTaskId !== undefined ? "afterTaskId" : "beforeTaskId";
    const anchorId = input.afterTaskId ?? input.beforeTaskId;
    if (anchorId === undefined) {
      const [last] = await tx.execute<{ position: string }>(
        sql`select position from tasks where ${others} order by position desc limit 1`,
      );
      previous = last?.position ?? null;
      next = null;
    } else {
      const [anchor] = await tx.execute<{ position: string }>(sql`
        select position from tasks
        where id = ${anchorId} and ${others} and deleted_at is null`);
      if (!anchor) {
        throw fieldError(
          anchorField,
          toBacklog ? "Not another task of the backlog." : "Not another task of the target column.",
        );
      }
      if (anchorField === "afterTaskId") {
        previous = anchor.position;
        const [following] = await tx.execute<{ position: string }>(sql`
          select position from tasks
          where ${others} and position > ${anchor.position}::text collate "C"
          order by position limit 1`);
        next = following?.position ?? null;
      } else {
        next = anchor.position;
        const [preceding] = await tx.execute<{ position: string }>(sql`
          select position from tasks
          where ${others} and position < ${anchor.position}::text collate "C"
          order by position desc limit 1`);
        previous = preceding?.position ?? null;
      }
    }

    // Already in that gap: keep the key, so a no-op move changes no position.
    const sameColumn = before.column_id === input.columnId;
    const inGap =
      sameColumn &&
      (previous === null || previous < before.position) &&
      (next === null || before.position < next);
    const position = inGap ? before.position : positionBetween(previous, next);

    await tx.execute(sql`
      update tasks set column_id = ${input.columnId}, position = ${position},
        sprint_id = ${place.sprintId}, version = version + 1, updated_at = now()
      where id = ${before.id}`);

    await recordPlaceChange(
      tx,
      actor,
      before.id,
      { columnId: before.column_id, sprintId: before.sprint_id },
      { columnId: input.columnId, sprintId: place.sprintId },
    );
    if (place.sprintId !== before.sprint_id) {
      await syncSubtaskSprints(tx, actor, context, before.id, place.sprintId);
    }

    const moved = await findTask(tx, before.id);
    if (!moved) throw taskNotFound();
    await publishEvent(tx, taskEvent("task.moved", moved, actor));
    // A sub-task that changes category, or goes to or from the backlog, changes its parent's
    // progress (WS-133 section 7).
    if ((before.column_category ?? "backlog") !== (moved.column_category ?? "backlog")) {
      await announceParents(tx, actor, [moved.parent_task_id]);
    }
    return withLinks(tx, actor, moved);
  });
}

/**
 * Soft-deletes a task (WT-03 decision 12, WS-032): it keeps its key, column and place, and
 * disappears from every view but the deleted list. Members delete only tasks they
 * reported; Managers and Admins any (`canDeleteTask`).
 */
export async function deleteTask(actor: Actor, ref: string, db: Database = getDb()): Promise<void> {
  requirePermission(actor, "tasks:delete_own");

  await db.transaction(async (tx) => {
    const found = await findTask(tx, ref);
    if (!found) throw taskNotFound();
    await lockWritableProject(tx, actor, found.project_id, { missing: taskNotFound() });
    const task = await findTask(tx, found.id, { lock: sql`for update of t` });
    if (!task) throw taskNotFound();
    if (!canDeleteTask(actor, { reporterId: task.reporter_account_id })) throw forbidden();
    // A parent goes only once its sub-tasks are deleted or detached (WT-09 decision 5).
    const subtasks = await liveSubtasks(tx, task.id);
    if (subtasks > 0) throw hasSubtasks(subtasks);

    const [deleted] = await tx.execute<{ version: number }>(sql`
      update tasks set deleted_at = now(), deleted_by = ${actor.accountId},
        version = version + 1, updated_at = now()
      where id = ${task.id}
      returning version`);
    if (!deleted) throw taskNotFound();
    await recordTaskEvent(tx, { taskId: task.id, actor, type: "deleted" });
    await publishEvent(tx, taskEvent("task.deleted", { ...task, version: deleted.version }, actor));
    await announceParents(tx, actor, [task.parent_task_id]);
  });
}

/** Brings a deleted task back where it was. A task that is not deleted is returned as is. */
export async function restoreTask(
  actor: Actor,
  ref: string,
  db: Database = getDb(),
): Promise<Task> {
  requirePermission(actor, "tasks:delete_any");

  return db.transaction(async (tx) => {
    const found = await findAnyTask(tx, ref);
    if (!found) throw taskNotFound();
    // A task whose place breaks the sprint rule goes to the end of the backlog (WS-141), and
    // a sub-task goes where its parent is (WS-145).
    await lockWritableProject(tx, actor, found.project_id, {
      mode: "exclusive",
      missing: taskNotFound(),
    });
    const enabled = await sprintsEnabled(tx, found.project_id);
    if (enabled) await lockFirstColumn(tx, found.project_id);
    const context = await lockSprintContext(tx, found.project_id, enabled);
    // The live parent's row is locked with the task's, in id order (WS-147 section 2).
    const [parentRow] = await tx.execute<{ id: string }>(sql`
      select id from tasks where deleted_at is null
        and id = (select parent_task_id from tasks where id = ${found.id})`);
    if (parentRow) await lockTasks(tx, [found.id, parentRow.id]);
    const task = await findAnyTask(tx, found.id, sql`for update of t`);
    if (!task) throw taskNotFound();
    if (task.deleted_at === null) return withLinks(tx, actor, task);

    // A sub-task whose parent is deleted, is now a sub-task itself or is full comes back as a
    // normal task (WT-09 decisions 1, 3 and 5, WS-147), and so does, in a project with
    // sprints, one whose parent is in a completed sprint without it (WS-145 section 3).
    const live = task.parent_task_id === null ? undefined : await findTask(tx, task.parent_task_id);
    const parent =
      live?.parent_task_id === null && (await liveSubtasks(tx, live.id)) < MAX_SUBTASKS
        ? live
        : undefined;
    const place = await placeFor(tx, context, placed(task, parent), { kind: "stay" });
    const detach =
      task.parent_task_id !== null && (parent === undefined || place.detached === true);
    // Under its parent, it has the parent's epic (WT-09 decision 2); alone, its own.
    const epicId = parent === undefined || detach ? task.epic_id : parent.epic_id;
    await tx.execute(sql`
      update tasks set deleted_at = null, deleted_by = null,
        ${detach ? sql`parent_task_id = null,` : sql``}
        epic_id = ${epicId},
        sprint_id = ${place.sprintId}, column_id = ${place.columnId},
        position = ${place.position ?? task.position},
        version = version + 1, updated_at = now()
      where id = ${task.id}`);
    await recordTaskEvent(tx, { taskId: task.id, actor, type: "restored" });
    if (detach) {
      await recordTaskEvent(tx, {
        taskId: task.id,
        actor,
        type: "field_changed",
        field: "parentId",
        oldValue: task.parent_task_id,
        newValue: null,
      });
    }
    if (epicId !== task.epic_id) {
      await recordTaskEvent(tx, {
        taskId: task.id,
        actor,
        type: "field_changed",
        field: "epicId",
        oldValue: task.epic_id,
        newValue: epicId,
      });
    }
    await recordPlaceChange(
      tx,
      actor,
      task.id,
      { columnId: task.column_id, sprintId: task.sprint_id },
      place,
    );

    const restored = await findTask(tx, task.id);
    if (!restored) throw taskNotFound();
    await publishEvent(tx, taskEvent("task.restored", restored, actor));
    await announceParents(tx, actor, [restored.parent_task_id]);
    return withLinks(tx, actor, restored);
  });
}
