import { z } from "zod";

import type { EndpointContract } from "@/lib/openapi/contract";

import { accountKindSchema } from "./account-ref";
import { attachmentMediaType, attachmentSchema } from "./attachments";
import {
  BUG_REPORT_OUTCOMES,
  routedLayerSchema,
  severitySchema,
  TASK_LINK_TYPES,
} from "./bug-reports";
import { columnCategorySchema } from "./columns";
import { commentKindSchema } from "./comments";
import { calendarDateSchema } from "./dates";
import { epicStatusSchema } from "./epics";
import { labelColourSchema } from "./labels";
import { projectKeySchema, projectParamsSchema, projectVisibilitySchema } from "./projects";
import { sprintStateSchema } from "./sprints";
import { prioritySchema, taskTypeSchema } from "./tasks";

/** The portable copy WI-212 and WI-213 read. Version 1 is the first format (WS-211). */
export const PROJECT_EXPORT_FORMAT = "symdeck.project-export";
export const PROJECT_EXPORT_VERSION = 1;

const when = z.iso.datetime();
const whenOrNull = when.nullable();
const id = z.uuid();
const idOrNull = id.nullable();

const exportProjectSchema = z.strictObject({
  id,
  key: projectKeySchema,
  name: z.string(),
  description: z.string(),
  visibility: projectVisibilitySchema,
  sprintsEnabled: z.boolean(),
  archivedAt: whenOrNull,
  nextTaskNumber: z.int().positive(),
  triageTeamId: idOrNull,
  version: z.int().min(1),
  createdByAccountId: idOrNull,
  createdAt: when,
  updatedAt: when,
});

const exportColumnSchema = z.strictObject({
  id,
  name: z.string(),
  category: columnCategorySchema,
  position: z.string(),
  version: z.int().min(1),
  createdAt: when,
  updatedAt: when,
});

const exportEpicSchema = z.strictObject({
  id,
  title: z.string(),
  description: z.string(),
  status: epicStatusSchema,
  startDate: calendarDateSchema.nullable(),
  targetDate: calendarDateSchema.nullable(),
  version: z.int().min(1),
  createdByAccountId: idOrNull,
  createdAt: when,
  updatedAt: when,
});

const exportLabelSchema = z.strictObject({
  id,
  name: z.string(),
  colour: labelColourSchema,
  version: z.int().min(1),
  createdAt: when,
  updatedAt: when,
});

const exportSprintSchema = z.strictObject({
  id,
  name: z.string(),
  goal: z.string(),
  startDate: calendarDateSchema,
  endDate: calendarDateSchema,
  state: sprintStateSchema,
  startedAt: whenOrNull,
  completedAt: whenOrNull,
  totalPoints: z.number().nullable(),
  completedPoints: z.number().nullable(),
  totalTasks: z.int().nullable(),
  completedTasks: z.int().nullable(),
  unestimated: z.int().nullable(),
  version: z.int().min(1),
  createdByAccountId: idOrNull,
  createdAt: when,
  updatedAt: when,
});

const exportTaskSchema = z.strictObject({
  id,
  number: z.int().positive(),
  key: z.string(),
  type: taskTypeSchema,
  title: z.string(),
  description: z.string(),
  columnId: idOrNull,
  position: z.string(),
  assigneeTeamId: idOrNull,
  assigneeAccountId: idOrNull,
  epicId: idOrNull,
  parentTaskId: idOrNull,
  sprintId: idOrNull,
  severity: severitySchema.nullable(),
  fingerprint: z.string().nullable(),
  occurrences: z.int().nonnegative(),
  lastReportedAt: whenOrNull,
  priority: prioritySchema,
  dueDate: calendarDateSchema.nullable(),
  storyPoints: z.number().nullable(),
  reporterAccountId: id,
  version: z.int().min(1),
  deletedAt: whenOrNull,
  deletedByAccountId: idOrNull,
  createdAt: when,
  updatedAt: when,
});

const exportCommentSchema = z.strictObject({
  id,
  taskId: id,
  kind: commentKindSchema,
  authorAccountId: idOrNull,
  body: z.string(),
  createdAt: when,
});

const exportEventSchema = z.strictObject({
  id: z.int().positive(),
  taskId: id,
  actorAccountId: idOrNull,
  type: z.string(),
  field: z.string().nullable(),
  oldValue: z.unknown().nullable(),
  newValue: z.unknown().nullable(),
  createdAt: when,
});

const exportInternalLinkSchema = z.strictObject({
  fromTaskId: id,
  toTaskId: id,
  type: z.enum(TASK_LINK_TYPES),
  createdByAccountId: idOrNull,
  createdAt: when,
});

const exportExternalLinkSchema = z.strictObject({
  taskId: id,
  type: z.enum(TASK_LINK_TYPES),
  direction: z.enum(["outgoing", "incoming"]),
  otherTaskId: id,
  otherTaskKey: z.string(),
  otherTaskTitle: z.string(),
  otherProjectId: id,
  otherProjectKey: projectKeySchema,
  createdByAccountId: idOrNull,
  createdAt: when,
});

const exportAttachmentSchema = z.strictObject({
  id,
  taskId: id,
  filename: attachmentSchema.shape.filename,
  mediaType: attachmentMediaType,
  sizeBytes: z.int().positive(),
  createdAt: when,
  uploaderAccountId: id,
  bytesBase64: z.string(),
});

const exportBugReportSchema = z.strictObject({
  id,
  agentAccountId: id,
  taskId: id,
  outcome: z.enum(BUG_REPORT_OUTCOMES),
  originLayer: z.string(),
  confidence: z.number().nullable(),
  severity: severitySchema,
  fingerprint: z.string(),
  runId: z.string().nullable(),
  payload: z.unknown(),
  createdAt: when,
});

const exportAccountSchema = z.strictObject({
  id,
  name: z.string(),
  email: z.string().nullable(),
  kind: accountKindSchema,
});

const exportTeamSchema = z.strictObject({
  id,
  name: z.string(),
});

export const projectExportSchema = z
  .strictObject({
    format: z.literal(PROJECT_EXPORT_FORMAT),
    version: z.literal(PROJECT_EXPORT_VERSION),
    project: exportProjectSchema,
    columns: z.array(exportColumnSchema),
    epics: z.array(exportEpicSchema),
    labels: z.array(exportLabelSchema),
    taskLabels: z.array(z.strictObject({ taskId: id, labelId: id })),
    sprints: z.array(exportSprintSchema),
    tasks: z.array(exportTaskSchema),
    comments: z.array(exportCommentSchema),
    events: z.array(exportEventSchema),
    links: z.strictObject({
      internal: z.array(exportInternalLinkSchema),
      external: z.array(exportExternalLinkSchema),
    }),
    attachments: z.array(exportAttachmentSchema),
    routingRules: z.array(z.strictObject({ originLayer: routedLayerSchema, teamId: id })),
    bugReports: z.array(exportBugReportSchema),
    grants: z.strictObject({
      directAccountIds: z.array(id),
      teamIds: z.array(id),
    }),
    accounts: z.array(exportAccountSchema),
    teams: z.array(exportTeamSchema),
  })
  .meta({ id: "ProjectExport" });

export type ProjectExport = z.infer<typeof projectExportSchema>;

const MANAGE = {
  kind: "permission",
  permission: "projects:manage",
  sessionOnly: true,
} as const;

export const exportProjectContract = {
  method: "post",
  path: "/api/v1/projects/{projectId}/export",
  summary: "Export a project",
  description:
    "A versioned copy of one project for a later import: its settings, work, history, " +
    "links and attachment bytes. Installation credentials and sessions are not included. " +
    "An archived project can be exported.",
  access: MANAGE,
  request: { params: projectParamsSchema },
  responses: {
    200: { description: "The portable project document.", schema: projectExportSchema },
    404: { description: "There is no such project.", problem: true },
  },
} as const satisfies EndpointContract;
