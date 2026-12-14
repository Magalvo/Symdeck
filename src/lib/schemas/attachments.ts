import { z } from "zod";

import type { EndpointContract } from "@/lib/openapi/contract";

import { pageSchema, paginationQuerySchema } from "./pagination";
import { taskParamsSchema } from "./tasks";

export const DEFAULT_ATTACHMENT_FILE_BYTES = 10 * 1024 * 1024;
export const DEFAULT_ATTACHMENT_PROJECT_BYTES = 1024 * 1024 * 1024;
export const attachmentMediaType = z.enum([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/csv",
]);
export type AttachmentMediaType = z.infer<typeof attachmentMediaType>;

function safeFilename(name: string): boolean {
  for (const character of name) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code === 127 || character === "/" || character === "\\") return false;
  }
  return true;
}

const filename = z
  .string()
  .min(1)
  .max(255)
  .refine(
    (name) =>
      name.trim() !== "" &&
      name !== "." &&
      name !== ".." &&
      name.isWellFormed() &&
      safeFilename(name),
    "Use a file name without path separators or control characters.",
  );
export const attachmentSchema = z
  .strictObject({
    id: z.uuid(),
    filename,
    mediaType: attachmentMediaType,
    sizeBytes: z.int().positive(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "TaskAttachment" });
export type Attachment = z.infer<typeof attachmentSchema>;
export const attachmentPageSchema = pageSchema(attachmentSchema)
  .extend({
    quota: z.strictObject({
      usedBytes: z.int().nonnegative(),
      limitBytes: z.int().positive(),
      fileLimitBytes: z.int().positive(),
    }),
  })
  .meta({ id: "TaskAttachmentPage" });
export type AttachmentPage = z.infer<typeof attachmentPageSchema>;

const path = "/api/v1/tasks/{taskId}/attachments";
const read = { kind: "permission", permission: "tasks:read", sessionOnly: true } as const;
const missing = {
  description: "There is no accessible task or attachment at this path.",
  problem: true,
} as const;

export const listAttachmentsContract = {
  method: "get",
  path,
  summary: "List task attachments and project quota",
  description: "Newest first, using descending attachment ID to break ties.",
  access: read,
  request: { params: taskParamsSchema, query: paginationQuerySchema },
  responses: {
    200: { description: "Attachment metadata and project quota.", schema: attachmentPageSchema },
    404: missing,
  },
} as const satisfies EndpointContract;

export const uploadAttachmentContract = {
  method: "post",
  path,
  summary: "Upload one file to a task",
  access: { kind: "permission", permission: "tasks:write", sessionOnly: true },
  request: {
    params: taskParamsSchema,
    query: z.strictObject({ filename }),
    binary: { mediaType: attachmentMediaType, defaultMaxBytes: DEFAULT_ATTACHMENT_FILE_BYTES },
  },
  responses: {
    201: { description: "The stored attachment.", schema: attachmentSchema },
    404: missing,
    409: { problems: ["project_archived", "attachment_quota_exceeded"] },
  },
} as const satisfies EndpointContract;

const attachmentParams = taskParamsSchema.extend({ fileId: z.uuid() });

export const downloadAttachmentContract = {
  method: "get",
  path: `${path}/{fileId}`,
  summary: "Download a task attachment",
  access: read,
  request: { params: attachmentParams },
  responses: {
    200: { description: "The original bytes as a file download.", binary: attachmentMediaType },
    404: missing,
  },
} as const satisfies EndpointContract;

export const removeAttachmentContract = {
  method: "delete",
  path: `${path}/{fileId}`,
  summary: "Remove a task attachment",
  description:
    "Permanently removes this file from the task and releases its project storage quota.",
  access: { kind: "permission", permission: "tasks:write", sessionOnly: true },
  request: { params: attachmentParams },
  responses: {
    204: { description: "The attachment was removed.", noContent: true },
    404: missing,
    409: { problems: ["project_archived"] },
  },
} as const satisfies EndpointContract;
