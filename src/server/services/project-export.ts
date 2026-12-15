import { asc, eq, getTableColumns, inArray, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";

import {
  PROJECT_EXPORT_FORMAT,
  PROJECT_EXPORT_VERSION,
  type ProjectExport,
  projectExportSchema,
} from "@/lib/schemas/project-export";
import type { Actor } from "@/server/auth/actor";
import { requirePermission } from "@/server/auth/actor";
import { type Database, getDb } from "@/server/db/client";
import {
  accounts,
  bugReports,
  columns,
  comments,
  epics,
  importedProjectIdentities,
  importedTaskReferences,
  labels,
  projectDirectGrants,
  projects,
  projectTeamGrants,
  routingRules,
  sprints,
  taskAttachments,
  taskEvents,
  taskLabels,
  taskLinks,
  tasks,
  teams,
} from "@/server/db/schema";
import { notFound } from "@/server/http/errors";

import { recordAudit } from "./audit";
import { requireProjectReachability } from "./projects";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

function iso(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function isoOrNull(value: Date | string | null): string | null {
  return value === null ? null : iso(value);
}

function addNamedId(ids: Set<string>, ...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && z.uuid().safeParse(value).success) ids.add(value);
  }
}

function numberOrNull(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) throw new Error("A numeric project field was not a number.");
  return parsed;
}

/** A portable copy of one project the actor may manage (WS-211). */
export async function exportProject(
  actor: Actor,
  ref: string,
  db: Database = getDb(),
): Promise<ProjectExport> {
  requirePermission(actor, "projects:manage");

  return db.transaction(async (tx) => {
    const project = await loadProject(tx, ref);
    if (!project) throw notFound("There is no such project.");
    await requireProjectReachability(tx, actor, project.id);
    const document = projectExportSchema.parse(await buildExport(tx, project));
    await recordAudit(tx, {
      actor,
      action: "project.exported",
      entity: "project",
      entityId: project.id,
      data: { key: project.key },
    });
    return document;
  });
}

async function loadProject(tx: Tx, ref: string) {
  const byId = z.uuid().safeParse(ref).success;
  const [project] = await tx
    .select()
    .from(projects)
    .where(byId ? eq(projects.id, ref) : eq(projects.key, ref));
  return project;
}

const { search: _search, ...taskColumns } = getTableColumns(tasks);

async function buildExport(tx: Tx, project: typeof projects.$inferSelect) {
  const projectId = project.id;
  const [
    columnRows,
    epicRows,
    labelRows,
    sprintRows,
    taskRows,
    commentRows,
    eventRows,
    attachmentRows,
    ruleRows,
    reportRows,
    directRows,
    teamGrantRows,
  ] = await Promise.all([
    tx
      .select()
      .from(columns)
      .where(eq(columns.projectId, projectId))
      .orderBy(asc(columns.position)),
    tx
      .select()
      .from(epics)
      .where(eq(epics.projectId, projectId))
      .orderBy(asc(epics.createdAt), asc(epics.id)),
    tx
      .select()
      .from(labels)
      .where(eq(labels.projectId, projectId))
      .orderBy(asc(labels.name), asc(labels.id)),
    tx
      .select()
      .from(sprints)
      .where(eq(sprints.projectId, projectId))
      .orderBy(asc(sprints.createdAt), asc(sprints.id)),
    tx
      .select(taskColumns)
      .from(tasks)
      .where(eq(tasks.projectId, projectId))
      .orderBy(asc(tasks.number)),
    tx
      .select({
        id: comments.id,
        taskId: comments.taskId,
        kind: comments.kind,
        authorAccountId: comments.authorAccountId,
        importedAuthorId: comments.importedAuthorId,
        body: comments.body,
        createdAt: comments.createdAt,
      })
      .from(comments)
      .innerJoin(tasks, eq(comments.taskId, tasks.id))
      .where(eq(tasks.projectId, projectId))
      .orderBy(asc(comments.createdAt), asc(comments.id)),
    tx
      .select({
        id: taskEvents.id,
        taskId: taskEvents.taskId,
        actorAccountId: taskEvents.actorAccountId,
        importedActorId: taskEvents.importedActorId,
        type: taskEvents.type,
        field: taskEvents.field,
        oldValue: taskEvents.oldValue,
        newValue: taskEvents.newValue,
        createdAt: taskEvents.createdAt,
      })
      .from(taskEvents)
      .innerJoin(tasks, eq(taskEvents.taskId, tasks.id))
      .where(eq(tasks.projectId, projectId))
      .orderBy(asc(taskEvents.createdAt), asc(taskEvents.id)),
    tx
      .select()
      .from(taskAttachments)
      .where(eq(taskAttachments.projectId, projectId))
      .orderBy(asc(taskAttachments.createdAt), asc(taskAttachments.id)),
    tx
      .select()
      .from(routingRules)
      .where(eq(routingRules.projectId, projectId))
      .orderBy(asc(routingRules.originLayer)),
    tx
      .select()
      .from(bugReports)
      .where(eq(bugReports.projectId, projectId))
      .orderBy(asc(bugReports.createdAt), asc(bugReports.id)),
    tx
      .select({ accountId: projectDirectGrants.accountId })
      .from(projectDirectGrants)
      .where(eq(projectDirectGrants.projectId, projectId))
      .orderBy(asc(projectDirectGrants.accountId)),
    tx
      .select({ teamId: projectTeamGrants.teamId })
      .from(projectTeamGrants)
      .where(eq(projectTeamGrants.projectId, projectId))
      .orderBy(asc(projectTeamGrants.teamId)),
  ]);

  const labelIds = labelRows.map((label) => label.id);
  const taskLabelRows =
    labelIds.length === 0
      ? []
      : await tx
          .select({ taskId: taskLabels.taskId, labelId: taskLabels.labelId })
          .from(taskLabels)
          .where(inArray(taskLabels.labelId, labelIds))
          .orderBy(asc(taskLabels.taskId), asc(taskLabels.labelId));

  const fromTask = alias(tasks, "export_from_task");
  const toTask = alias(tasks, "export_to_task");
  const fromProject = alias(projects, "export_from_project");
  const toProject = alias(projects, "export_to_project");
  const linkRows = await tx
    .select({
      type: taskLinks.type,
      fromTaskId: taskLinks.fromTaskId,
      toTaskId: taskLinks.toTaskId,
      createdBy: taskLinks.createdBy,
      importedCreatorId: taskLinks.importedCreatorId,
      createdAt: taskLinks.createdAt,
      fromProjectId: fromTask.projectId,
      toProjectId: toTask.projectId,
      fromNumber: fromTask.number,
      toNumber: toTask.number,
      fromTitle: fromTask.title,
      toTitle: toTask.title,
      fromProjectKey: fromProject.key,
      toProjectKey: toProject.key,
    })
    .from(taskLinks)
    .innerJoin(fromTask, eq(taskLinks.fromTaskId, fromTask.id))
    .innerJoin(toTask, eq(taskLinks.toTaskId, toTask.id))
    .innerJoin(fromProject, eq(fromTask.projectId, fromProject.id))
    .innerJoin(toProject, eq(toTask.projectId, toProject.id))
    .where(or(eq(fromTask.projectId, projectId), eq(toTask.projectId, projectId)))
    .orderBy(asc(taskLinks.createdAt), asc(taskLinks.fromTaskId), asc(taskLinks.toTaskId));

  const internal = [];
  const storedReferences = await tx
    .select()
    .from(importedTaskReferences)
    .where(eq(importedTaskReferences.projectId, projectId))
    .orderBy(asc(importedTaskReferences.createdAt), asc(importedTaskReferences.id));
  const external = storedReferences.map(
    ({ id: _id, projectId: _projectId, importedCreatorId, createdAt, ...row }) => ({
      ...row,
      createdByAccountId: importedCreatorId,
      createdAt: iso(createdAt),
    }),
  );
  for (const link of linkRows) {
    const createdAt = iso(link.createdAt);
    if (link.fromProjectId === projectId && link.toProjectId === projectId) {
      internal.push({
        fromTaskId: link.fromTaskId,
        toTaskId: link.toTaskId,
        type: link.type,
        createdByAccountId: link.createdBy ?? link.importedCreatorId,
        createdAt,
      });
      continue;
    }
    const fromHere = link.fromProjectId === projectId;
    external.push({
      taskId: fromHere ? link.fromTaskId : link.toTaskId,
      type: link.type,
      direction: fromHere ? ("outgoing" as const) : ("incoming" as const),
      otherTaskId: fromHere ? link.toTaskId : link.fromTaskId,
      otherTaskKey: `${fromHere ? link.toProjectKey : link.fromProjectKey}-${String(fromHere ? link.toNumber : link.fromNumber)}`,
      otherTaskTitle: fromHere ? link.toTitle : link.fromTitle,
      otherProjectId: fromHere ? link.toProjectId : link.fromProjectId,
      otherProjectKey: fromHere ? link.toProjectKey : link.fromProjectKey,
      createdByAccountId: link.createdBy ?? link.importedCreatorId,
      createdAt,
    });
  }

  const accountIds = new Set<string>();
  const teamIds = new Set<string>(teamGrantRows.map((row) => row.teamId));
  if (project.createdBy) accountIds.add(project.createdBy);
  if (project.triageTeamId) teamIds.add(project.triageTeamId);
  for (const row of directRows) accountIds.add(row.accountId);
  for (const row of epicRows) if (row.createdBy) accountIds.add(row.createdBy);
  for (const row of sprintRows) if (row.createdBy) accountIds.add(row.createdBy);
  for (const row of taskRows) {
    if (row.reporterAccountId) accountIds.add(row.reporterAccountId);
    if (row.assigneeAccountId) accountIds.add(row.assigneeAccountId);
    if (row.deletedBy) accountIds.add(row.deletedBy);
    if (row.assigneeTeamId) teamIds.add(row.assigneeTeamId);
  }
  for (const row of commentRows) if (row.authorAccountId) accountIds.add(row.authorAccountId);
  for (const row of eventRows) {
    if (row.actorAccountId) accountIds.add(row.actorAccountId);
    if (row.field === "assigneeAccountId") addNamedId(accountIds, row.oldValue, row.newValue);
    if (row.field === "assigneeTeamId") addNamedId(teamIds, row.oldValue, row.newValue);
  }
  for (const row of attachmentRows)
    if (row.uploaderAccountId) accountIds.add(row.uploaderAccountId);
  for (const row of linkRows) if (row.createdBy) accountIds.add(row.createdBy);
  for (const row of reportRows) if (row.agentAccountId) accountIds.add(row.agentAccountId);
  for (const row of ruleRows) teamIds.add(row.teamId);

  const accountRows =
    accountIds.size === 0
      ? []
      : await tx
          .select({
            id: accounts.id,
            name: accounts.name,
            email: accounts.email,
            kind: accounts.kind,
          })
          .from(accounts)
          .where(inArray(accounts.id, [...accountIds]))
          .orderBy(asc(accounts.id));
  const teamRows =
    teamIds.size === 0
      ? []
      : await tx
          .select({ id: teams.id, name: teams.name })
          .from(teams)
          .where(inArray(teams.id, [...teamIds]))
          .orderBy(asc(teams.id));

  const historical = await tx
    .select({
      id: importedProjectIdentities.id,
      name: importedProjectIdentities.name,
      kind: importedProjectIdentities.kind,
    })
    .from(importedProjectIdentities)
    .where(eq(importedProjectIdentities.projectId, projectId))
    .orderBy(asc(importedProjectIdentities.id));

  return {
    format: PROJECT_EXPORT_FORMAT,
    version: PROJECT_EXPORT_VERSION,
    project: {
      id: project.id,
      key: project.key,
      name: project.name,
      description: project.description,
      visibility: project.visibility,
      sprintsEnabled: project.sprintsEnabled,
      archivedAt: isoOrNull(project.archivedAt),
      nextTaskNumber: project.nextTaskNumber,
      triageTeamId: project.triageTeamId,
      version: project.version,
      createdByAccountId: project.createdBy ?? project.importedCreatorId,
      createdAt: iso(project.createdAt),
      updatedAt: iso(project.updatedAt),
    },
    columns: columnRows.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      position: row.position,
      version: row.version,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
    })),
    epics: epicRows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      startDate: row.startDate,
      targetDate: row.targetDate,
      version: row.version,
      createdByAccountId: row.createdBy ?? row.importedCreatorId,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
    })),
    labels: labelRows.map((row) => ({
      id: row.id,
      name: row.name,
      colour: row.colour,
      version: row.version,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
    })),
    taskLabels: taskLabelRows,
    sprints: sprintRows.map((row) => ({
      id: row.id,
      name: row.name,
      goal: row.goal,
      startDate: row.startDate,
      endDate: row.endDate,
      state: row.state,
      startedAt: isoOrNull(row.startedAt),
      completedAt: isoOrNull(row.completedAt),
      totalPoints: numberOrNull(row.totalPoints),
      completedPoints: numberOrNull(row.completedPoints),
      totalTasks: row.totalTasks,
      completedTasks: row.completedTasks,
      unestimated: row.unestimated,
      version: row.version,
      createdByAccountId: row.createdBy ?? row.importedCreatorId,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
    })),
    tasks: taskRows.map((row) => ({
      id: row.id,
      number: row.number,
      key: `${project.key}-${String(row.number)}`,
      type: row.type,
      title: row.title,
      description: row.description,
      columnId: row.columnId,
      position: row.position,
      assigneeTeamId: row.assigneeTeamId,
      assigneeAccountId: row.assigneeAccountId,
      epicId: row.epicId,
      parentTaskId: row.parentTaskId,
      sprintId: row.sprintId,
      severity: row.severity,
      fingerprint: row.fingerprint,
      occurrences: row.occurrences,
      lastReportedAt: isoOrNull(row.lastReportedAt),
      priority: row.priority,
      dueDate: row.dueDate,
      storyPoints: numberOrNull(row.storyPoints),
      reporterAccountId: row.reporterAccountId ?? row.importedReporterId,
      version: row.version,
      deletedAt: isoOrNull(row.deletedAt),
      deletedByAccountId: row.deletedBy ?? row.importedDeleterId,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
    })),
    comments: commentRows.map((row) => ({
      id: row.id,
      taskId: row.taskId,
      kind: row.kind,
      authorAccountId: row.authorAccountId ?? row.importedAuthorId,
      body: row.body,
      createdAt: iso(row.createdAt),
    })),
    events: eventRows.map((row) => ({
      id: row.id,
      taskId: row.taskId,
      actorAccountId: row.actorAccountId ?? row.importedActorId,
      type: row.type,
      field: row.field,
      oldValue: row.oldValue,
      newValue: row.newValue,
      createdAt: iso(row.createdAt),
    })),
    links: {
      internal,
      external: [
        ...new Map(
          external.map((link) => [
            `${link.taskId}:${link.type}:${link.direction}:${link.otherProjectId}:${link.otherTaskId}`,
            link,
          ]),
        ).values(),
      ],
    },
    attachments: attachmentRows.map((row) => ({
      id: row.id,
      taskId: row.taskId,
      filename: row.filename,
      mediaType: row.mediaType,
      sizeBytes: row.sizeBytes,
      createdAt: iso(row.createdAt),
      uploaderAccountId: row.uploaderAccountId ?? row.importedUploaderId,
      bytesBase64: Buffer.from(row.bytes).toString("base64"),
    })),
    routingRules: ruleRows.map((row) => ({ originLayer: row.originLayer, teamId: row.teamId })),
    bugReports: reportRows.map((row) => ({
      id: row.id,
      agentAccountId: row.agentAccountId ?? row.importedAgentId,
      taskId: row.taskId,
      outcome: row.outcome,
      originLayer: row.originLayer,
      confidence: row.confidence,
      severity: row.severity,
      fingerprint: row.fingerprint,
      runId: row.runId,
      payload: row.payload,
      createdAt: iso(row.createdAt),
    })),
    grants: {
      directAccountIds: directRows.map((row) => row.accountId),
      teamIds: teamGrantRows.map((row) => row.teamId),
    },
    accounts: [...accountRows, ...historical.map((identity) => ({ ...identity, email: null }))],
    teams: teamRows,
  };
}
