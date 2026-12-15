import { z } from "zod";

import type { EndpointContract } from "@/lib/openapi/contract";

import { projectParamsSchema } from "./projects";
import { taskDescriptionSchema, taskTitleSchema } from "./tasks";
import { repositoryIdSchema, workItemHolderSchema } from "./work-item-identity";

const path = "/api/v1/projects/{projectId}/work-items/{repositoryId}/{workItemNumber}/reservation";
const params = projectParamsSchema.extend({
  repositoryId: repositoryIdSchema,
  workItemNumber: z
    .string()
    .regex(/^[1-9][0-9]{0,9}$/)
    .transform(Number)
    .pipe(z.int().max(2147483647)),
});
const access = { kind: "permission", permission: "tasks:write" } as const;
const clientId = z.uuid().transform((id) => id.toLowerCase());
const acquireRequest = z.strictObject({
  sessionId: clientId,
  title: taskTitleSchema,
  description: taskDescriptionSchema.optional(),
});
export type WorkItemReference = z.infer<typeof params>;
export type AcquireWorkItemRequest = z.infer<typeof acquireRequest>;

const response = {
  description: "The active reservation held by this session.",
  schema: z
    .strictObject({
      taskId: z.uuid(),
      acquisitionId: z.uuid(),
      expiresAt: z.iso.datetime(),
    })
    .meta({ id: "WorkItemAcquisition" }),
};

export const acquireWorkItemContract = {
  method: "post",
  path,
  summary: "Acquire a work-item reservation",
  description:
    "Only worker agents can acquire a reservation. The first acquisition provisions its task.",
  access,
  request: { params, body: acquireRequest },
  responses: {
    200: response,
    404: { description: "There is no matching repository or task.", problem: true },
    409: { problems: ["project_archived", "work_item_reserved"] },
  },
} satisfies EndpointContract;

const key = z.strictObject({ sessionId: clientId, acquisitionId: clientId });
export type ReservationKey = z.infer<typeof key>;

const inspection = {
  description: "The linked task and its active holder, if any.",
  schema: z
    .strictObject({ taskId: z.uuid(), holder: workItemHolderSchema.nullable() })
    .meta({ id: "WorkItemReservation" }),
};
const missing = { description: "There is no matching repository or task.", problem: true } as const;

export const inspectWorkItemContract = {
  method: "get",
  path,
  summary: "Inspect a work-item reservation",
  access: { kind: "permission", permission: "tasks:read" },
  request: { params },
  responses: { 200: inspection, 404: missing },
} satisfies EndpointContract;

export const renewWorkItemContract = {
  method: "patch",
  path,
  summary: "Renew a work-item reservation",
  description: "Only the worker agent session holding the current acquisition can renew it.",
  access,
  request: { params, body: key },
  responses: {
    200: response,
    404: missing,
    409: { problems: ["project_archived", "work_item_reservation_lost"] },
  },
} satisfies EndpointContract;

export const releaseWorkItemContract = {
  method: "delete",
  path,
  summary: "Release a work-item reservation",
  description: "Only the worker agent session holding the current acquisition can release it.",
  access,
  request: { params, body: key },
  responses: {
    204: { description: "The reservation has been released.", noContent: true },
    404: missing,
    409: { problems: ["project_archived", "work_item_reservation_lost"] },
  },
} satisfies EndpointContract;
