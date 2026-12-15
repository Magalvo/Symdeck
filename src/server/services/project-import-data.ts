import { eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { ACTIVITY_EVENT_TYPES } from "@/lib/schemas/activity";
import { submitBugReportRequestSchema } from "@/lib/schemas/bug-reports";
import type { ProjectExport } from "@/lib/schemas/project-export";
import type { ProjectImportConfirmation } from "@/lib/schemas/project-import";
import { fieldReference, TASK_HISTORY_FIELDS } from "@/lib/schemas/task-fields";
import type { Database } from "@/server/db/client";
import {
  accounts,
  bugReports,
  columns,
  comments,
  epics,
  importedProjectIdentities,
  importedTaskReferences,
  labels,
  projects,
  routingRules,
  sprints,
  taskAttachments,
  taskLabels,
  taskLinks,
  tasks,
  teams,
} from "@/server/db/schema";
import { invalidRequest } from "@/server/http/errors";

import { recordTaskEvents } from "./task-events";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Confirmation = ProjectImportConfirmation;
type Ids = Map<string, string>;
type Lookup = (sourceId: string | null) => string | null;
interface Choice {
  account: Lookup;
  team: Lookup;
}
const EVENT_TYPE = z.enum([...ACTIVITY_EVENT_TYPES, "commented"]);

function reject(path: string, message: string): never {
  throw invalidRequest([{ path, message }]);
}

function idMap(items: readonly { id: string }[], field: string): Ids {
  const ids = new Map(items.map(({ id }) => [id, crypto.randomUUID()]));
  if (ids.size !== items.length) reject(field, "The file includes a duplicate identifier.");
  return ids;
}

function knownId(ids: Ids, sourceId: string, field: string): string {
  return ids.get(sourceId) ?? reject(field, "The file references an unknown identifier.");
}

function reference(ids: Ids, sourceId: string | null, field: string): string | null {
  return sourceId === null ? null : knownId(ids, sourceId, field);
}

function lookup(
  source: ReadonlySet<string>,
  destination: ReadonlySet<string>,
  mappings: Confirmation["accounts"],
  field: string,
): Lookup {
  const mapped = new Map<string, string | null>();
  for (const { sourceId, destinationId } of mappings) {
    if (
      !source.has(sourceId) ||
      mapped.has(sourceId) ||
      (destinationId !== null && !destination.has(destinationId))
    ) {
      reject(field, "Choose an existing eligible identity once for each source identity.");
    }
    mapped.set(sourceId, destinationId);
  }
  return (id) => {
    if (id === null) return null;
    if (!source.has(id)) reject(field, "The file references an unknown identity.");
    return mapped.get(id) ?? null;
  };
}

export async function resolveImportChoices(
  tx: Tx,
  document: ProjectExport,
  confirmation: Confirmation,
): Promise<Choice> {
  const accountIds = [
    ...new Set(confirmation.accounts.flatMap(({ destinationId }) => destinationId ?? [])),
  ];
  // Take the strongest lock required by either mapping or granting before the project write.
  // Concurrent imports acquire all shared teams in the same order.
  const teamIds = [
    ...new Set([
      ...confirmation.teams.flatMap(({ destinationId }) => destinationId ?? []),
      ...confirmation.grants.teamIds,
    ]),
  ];
  const destinationAccounts =
    accountIds.length === 0
      ? []
      : await tx
          .select({
            id: accounts.id,
            kind: accounts.kind,
            disabledAt: accounts.disabledAt,
          })
          .from(accounts)
          .where(inArray(accounts.id, accountIds))
          .for("share");
  const destinationTeams =
    teamIds.length === 0
      ? []
      : await tx
          .select({ id: teams.id })
          .from(teams)
          .where(inArray(teams.id, teamIds))
          .orderBy(teams.id)
          .for("no key update");
  if (
    document.project.visibility === "organization" &&
    (confirmation.grants.accountIds.length > 0 || confirmation.grants.teamIds.length > 0)
  ) {
    reject("confirmation.grants", "Access grants require a restricted project.");
  }
  return {
    account: lookup(
      new Set(document.accounts.map(({ id }) => id)),
      new Set(
        destinationAccounts
          .filter(({ kind, disabledAt }) => kind === "human" && disabledAt === null)
          .map(({ id }) => id),
      ),
      confirmation.accounts,
      "confirmation.accounts",
    ),
    team: lookup(
      new Set(document.teams.map(({ id }) => id)),
      new Set(destinationTeams.map(({ id }) => id)),
      confirmation.teams,
      "confirmation.teams",
    ),
  };
}

function* batches<T>(items: readonly T[], size = 250): Generator<T[]> {
  for (let index = 0; index < items.length; index += size) yield items.slice(index, index + size);
}

function dates<T extends { createdAt: string; updatedAt: string }>(record: T) {
  return {
    ...record,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

function dateOrNull(value: string | null) {
  return value === null ? null : new Date(value);
}

function validatePlacements(document: ProjectExport) {
  if (
    !document.columns.some((column) => column.category === "done") ||
    document.tasks.some((task) => task.number >= document.project.nextTaskNumber)
  ) {
    reject("document", "The project needs a Done column and an available next task number.");
  }
  const byId = new Map(document.tasks.map((task) => [task.id, task]));
  const children = new Map<string, number>();
  for (const child of document.tasks) {
    if (child.parentTaskId === null) continue;
    const parent = byId.get(child.parentTaskId);
    if (parent === undefined) {
      reject("document.tasks", "A sub-task has an invalid parent or placement.");
    } else if (
      child.deletedAt === null &&
      (parent.parentTaskId !== null ||
        parent.deletedAt !== null ||
        child.sprintId !== parent.sprintId ||
        child.epicId !== parent.epicId)
    ) {
      reject("document.tasks", "A sub-task has an invalid parent or placement.");
    }
    if (child.deletedAt === null) {
      const count = (children.get(parent.id) ?? 0) + 1;
      if (count > 100) reject("document.tasks", "A task has more than 100 live sub-tasks.");
      children.set(parent.id, count);
    }
  }
}

function parentsFirst<T extends { id: string; parentTaskId: string | null }>(
  rows: readonly T[],
): T[] {
  const ordered: T[] = [];
  const children = new Map<string, T[]>();
  for (const row of rows) {
    if (row.parentTaskId === null) {
      ordered.push(row);
      continue;
    }
    const siblings = children.get(row.parentTaskId);
    if (siblings) siblings.push(row);
    else children.set(row.parentTaskId, [row]);
  }
  for (const parent of ordered) {
    const directChildren = children.get(parent.id);
    if (directChildren) ordered.push(...directChildren);
  }
  if (ordered.length !== rows.length)
    reject("document.tasks", "The task parent references contain a cycle.");
  return ordered;
}

function eventValue(
  value: unknown,
  event: ProjectExport["events"][number],
  maps: {
    accounts: Ids;
    teams: ReadonlyMap<string, { id: string; name: string }>;
    columns: Ids;
    epics: Ids;
    tasks: Ids;
    sprints: Ids;
    labels: Ids;
    attachments: Ids;
    reports: Ids;
  },
  destinationKey: string,
  taskNumbers: ReadonlyMap<string, number>,
): unknown {
  if (typeof value === "string" && event.type === "field_changed" && event.field) {
    const kind = fieldReference(event.field);
    if (kind === "teams") return maps.teams.get(value) ?? null;
    if (kind) return maps[kind].get(value) ?? null;
  }
  if (event.field === "labels" && Array.isArray(value)) {
    return value.map((label: unknown) => {
      const parsed = z.object({ id: z.uuid(), name: z.string() }).safeParse(label);
      return parsed.success
        ? { ...parsed.data, id: maps.labels.get(parsed.data.id) ?? parsed.data.id }
        : label;
    });
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const entry: Record<string, unknown> = { ...value };
  if (event.type === "created" || event.type === "moved") {
    if (typeof entry.columnId === "string")
      entry.columnId = maps.columns.get(entry.columnId) ?? null;
    if (typeof entry.sprintId === "string")
      entry.sprintId = maps.sprints.get(entry.sprintId) ?? null;
    if (typeof entry.parentId === "string") entry.parentId = maps.tasks.get(entry.parentId) ?? null;
    if (event.type === "created")
      entry.key = `${destinationKey}-${String(taskNumbers.get(event.taskId))}`;
  }
  if (event.type === "linked" || event.type === "unlinked") {
    const linked = z.object({ id: z.uuid(), title: z.string().optional() }).safeParse(entry.task);
    const id = linked.success ? maps.tasks.get(linked.data.id) : undefined;
    entry.task =
      linked.success && id
        ? {
            ...linked.data,
            id,
            key: `${destinationKey}-${String(taskNumbers.get(linked.data.id))}`,
          }
        : null;
  }
  if (event.type === "attachment_added" || event.type === "attachment_removed") {
    if (typeof entry.attachmentId === "string")
      entry.attachmentId = maps.attachments.get(entry.attachmentId) ?? null;
  }
  if (event.type === "reported_again" && typeof entry.reportId === "string") {
    entry.reportId = maps.reports.get(entry.reportId) ?? null;
  }
  return entry;
}

export async function importProjectData(
  tx: Tx,
  projectId: string,
  destinationKey: string,
  document: ProjectExport,
  choice: Choice,
): Promise<void> {
  validatePlacements(document);
  const maps = {
    accounts: idMap(document.accounts, "document.accounts"),
    teams: new Map(
      document.teams.map((team) => [
        team.id,
        { ...team, id: choice.team(team.id) ?? crypto.randomUUID() },
      ]),
    ),
    columns: idMap(document.columns, "document.columns"),
    epics: idMap(document.epics, "document.epics"),
    tasks: idMap(document.tasks, "document.tasks"),
    sprints: idMap(document.sprints, "document.sprints"),
    labels: idMap(document.labels, "document.labels"),
    attachments: idMap(document.attachments, "document.attachments"),
    reports: idMap(document.bugReports, "document.bugReports"),
  };
  if (maps.teams.size !== document.teams.length)
    reject("document.teams", "The file includes a duplicate team.");
  const commentIds = idMap(document.comments, "document.comments");
  const eventIds = new Set(document.events.map((event) => event.id));
  if (eventIds.size !== document.events.length)
    reject("document.events", "The file includes a duplicate event.");
  const author = (id: string | null) => reference(maps.accounts, id, "document.accounts");
  const requiredAuthor = (id: string) => knownId(maps.accounts, id, "document.accounts");
  const taskId = (id: string) => knownId(maps.tasks, id, "document.tasks");

  for (const batch of batches(document.accounts))
    await tx.insert(importedProjectIdentities).values(
      batch.map(({ id, name, kind }) => ({
        id: requiredAuthor(id),
        projectId,
        sourceAccountId: id,
        name,
        kind,
      })),
    );
  if (document.project.createdByAccountId)
    await tx
      .update(projects)
      .set({ importedCreatorId: author(document.project.createdByAccountId) })
      .where(eq(projects.id, projectId));
  for (const batch of batches(document.columns))
    await tx.insert(columns).values(
      batch.map(({ id, ...column }) => ({
        ...dates(column),
        id: knownId(maps.columns, id, "document.columns"),
        projectId,
      })),
    );
  for (const batch of batches(document.epics))
    await tx.insert(epics).values(
      batch.map(({ id, createdByAccountId, ...epic }) => ({
        ...dates(epic),
        id: knownId(maps.epics, id, "document.epics"),
        projectId,
        importedCreatorId: author(createdByAccountId),
      })),
    );
  for (const batch of batches(document.labels))
    await tx.insert(labels).values(
      batch.map(({ id, ...label }) => ({
        ...dates(label),
        id: knownId(maps.labels, id, "document.labels"),
        projectId,
      })),
    );
  for (const batch of batches(document.sprints))
    await tx.insert(sprints).values(
      batch.map(
        ({
          id,
          createdByAccountId,
          startedAt,
          completedAt,
          totalPoints,
          completedPoints,
          ...sprint
        }) => ({
          ...dates(sprint),
          id: knownId(maps.sprints, id, "document.sprints"),
          projectId,
          importedCreatorId: author(createdByAccountId),
          startedAt: dateOrNull(startedAt),
          completedAt: dateOrNull(completedAt),
          totalPoints: totalPoints?.toString() ?? null,
          completedPoints: completedPoints?.toString() ?? null,
        }),
      ),
    );

  const taskRows = document.tasks.map(
    ({
      id,
      key: _key,
      parentTaskId,
      columnId,
      sprintId,
      epicId,
      assigneeAccountId,
      assigneeTeamId,
      reporterAccountId,
      deletedByAccountId,
      deletedAt,
      lastReportedAt,
      ...task
    }) => ({
      ...dates(task),
      id: taskId(id),
      projectId,
      parentTaskId: reference(maps.tasks, parentTaskId, "document.tasks.parentTaskId"),
      columnId: reference(maps.columns, columnId, "document.tasks.columnId"),
      sprintId: reference(maps.sprints, sprintId, "document.tasks.sprintId"),
      epicId: reference(maps.epics, epicId, "document.tasks.epicId"),
      assigneeAccountId: choice.account(assigneeAccountId),
      assigneeTeamId: choice.team(assigneeTeamId),
      importedReporterId: requiredAuthor(reporterAccountId),
      importedDeleterId: author(deletedByAccountId),
      deletedAt: dateOrNull(deletedAt),
      lastReportedAt: dateOrNull(lastReportedAt),
    }),
  );
  for (const batch of batches(parentsFirst(taskRows))) await tx.insert(tasks).values(batch);

  for (const batch of batches(document.taskLabels))
    await tx.insert(taskLabels).values(
      batch.map((row) => ({
        taskId: taskId(row.taskId),
        labelId: knownId(maps.labels, row.labelId, "document.taskLabels"),
      })),
    );
  for (const batch of batches(document.comments))
    await tx.insert(comments).values(
      batch.map(({ id, taskId: sourceTaskId, authorAccountId, createdAt, ...row }) => ({
        ...row,
        id: knownId(commentIds, id, "document.comments"),
        taskId: taskId(sourceTaskId),
        importedAuthorId: author(authorAccountId),
        createdAt: new Date(createdAt),
      })),
    );
  for (const batch of batches(document.links.internal))
    await tx.insert(taskLinks).values(
      batch.map((row) => {
        const from = taskId(row.fromTaskId);
        const to = taskId(row.toTaskId);
        const reverse = row.type === "relates_to" && from > to;
        return {
          fromTaskId: reverse ? to : from,
          toTaskId: reverse ? from : to,
          type: row.type,
          importedCreatorId: author(row.createdByAccountId),
          createdAt: new Date(row.createdAt),
        };
      }),
    );
  for (const batch of batches(document.links.external))
    await tx.insert(importedTaskReferences).values(
      batch.map(({ taskId: sourceTaskId, createdByAccountId, createdAt, ...row }) => ({
        ...row,
        taskId: taskId(sourceTaskId),
        projectId,
        importedCreatorId: author(createdByAccountId),
        createdAt: new Date(createdAt),
      })),
    );
  // Keep the bytea parameters bounded independently of how many attachments are in the export.
  for (const {
    id,
    taskId: sourceTaskId,
    uploaderAccountId,
    bytesBase64,
    createdAt,
    ...attachment
  } of document.attachments) {
    await tx.insert(taskAttachments).values({
      ...attachment,
      id: knownId(maps.attachments, id, "document.attachments"),
      taskId: taskId(sourceTaskId),
      projectId,
      importedUploaderId: requiredAuthor(uploaderAccountId),
      bytes: Buffer.from(bytesBase64, "base64"),
      createdAt: new Date(createdAt),
    });
  }
  for (const batch of batches(document.bugReports))
    await tx.insert(bugReports).values(
      batch.map(({ id, taskId: sourceTaskId, agentAccountId, createdAt, payload, ...row }) => {
        const report = submitBugReportRequestSchema.safeParse(payload);
        if (!report.success) reject("document.bugReports", "A bug report payload is invalid.");
        return {
          ...row,
          id: knownId(maps.reports, id, "document.bugReports"),
          payload: report.data,
          taskId: taskId(sourceTaskId),
          projectId,
          importedAgentId: requiredAuthor(agentAccountId),
          createdAt: new Date(createdAt),
        };
      }),
    );
  const rules = document.routingRules.flatMap(({ originLayer, teamId }) => {
    const mapped = choice.team(teamId);
    return mapped ? [{ projectId, originLayer, teamId: mapped }] : [];
  });
  if (rules.length > 0) await tx.insert(routingRules).values(rules);
  const taskNumbers = new Map(document.tasks.map(({ id, number }) => [id, number]));
  const history = [...document.events].sort((a, b) => a.id - b.id);
  for (const batch of batches(history))
    await recordTaskEvents(
      tx,
      batch.map((event) => {
        const type = EVENT_TYPE.safeParse(event.type);
        if (!type.success)
          reject("document.events.type", "The file contains an unknown history event.");
        const field = TASK_HISTORY_FIELDS.find((field) => field === event.field);
        return {
          taskId: taskId(event.taskId),
          type: type.data,
          ...(field === undefined ? {} : { field }),
          actor: null,
          importedActorId: author(event.actorAccountId),
          importedAt: event.createdAt,
          oldValue: eventValue(event.oldValue, event, maps, destinationKey, taskNumbers),
          newValue: eventValue(event.newValue, event, maps, destinationKey, taskNumbers),
        };
      }),
    );
}
