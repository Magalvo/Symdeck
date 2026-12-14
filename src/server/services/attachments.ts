import { and, desc, eq, sql } from "drizzle-orm";

import {
  type Attachment,
  type AttachmentMediaType,
  attachmentMediaType,
  type AttachmentPage,
} from "@/lib/schemas/attachments";
import type { PaginationQuery } from "@/lib/schemas/pagination";
import { type Actor, requirePermission } from "@/server/auth/actor";
import { type Database, getDb } from "@/server/db/client";
import { taskAttachments } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import {
  attachmentQuotaExceeded,
  invalidRequest,
  notFound,
  payloadTooLarge,
  unsupportedMediaType,
} from "@/server/http/errors";
import { decodeCursor, encodeCursor } from "@/server/http/pagination";

import { lockWritableProject, requireProjectReachability } from "./projects";
import { recordTaskEvent } from "./task-events";
import { findLiveTask } from "./tasks";

const metadata = {
  id: taskAttachments.id,
  filename: taskAttachments.filename,
  mediaType: taskAttachments.mediaType,
  sizeBytes: taskAttachments.sizeBytes,
  createdAt: taskAttachments.createdAt,
};
function attachment(row: {
  id: string;
  filename: string;
  mediaType: string;
  sizeBytes: number;
  createdAt: Date;
}): Attachment {
  return {
    ...row,
    mediaType: attachmentMediaType.parse(row.mediaType),
    createdAt: row.createdAt.toISOString(),
  };
}

function missing() {
  return notFound("There is no accessible task or attachment at this path.");
}

async function projectQuota(
  db: Pick<Database, "select">,
  projectId: string,
): Promise<AttachmentPage["quota"]> {
  const [total] = await db
    .select({ size: sql`coalesce(sum(${taskAttachments.sizeBytes}), 0)`.mapWith(Number) })
    .from(taskAttachments)
    .where(eq(taskAttachments.projectId, projectId));
  const env = getEnv();
  return {
    usedBytes: total?.size ?? 0,
    limitBytes: env.ATTACHMENT_MAX_PROJECT_BYTES,
    fileLimitBytes: env.ATTACHMENT_MAX_FILE_BYTES,
  };
}

async function readableTask(db: Database, actor: Actor, taskRef: string) {
  requirePermission(actor, "tasks:read");
  const task = await findLiveTask(db, taskRef);
  if (!task) throw missing();
  await requireProjectReachability(db, actor, task.projectId, missing());
  return task;
}

export async function listAttachments(
  actor: Actor,
  taskRef: string,
  query: PaginationQuery,
  db = getDb(),
): Promise<AttachmentPage> {
  const task = await readableTask(db, actor, taskRef);
  const cursor = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
  const rows = await db
    .select({
      ...metadata,
      cursorTime: sql<string>`to_char(${taskAttachments.createdAt} at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(taskAttachments)
    .where(
      and(
        eq(taskAttachments.taskId, task.id),
        cursor === undefined
          ? undefined
          : sql`(${taskAttachments.createdAt}, ${taskAttachments.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`,
      ),
    )
    .orderBy(desc(taskAttachments.createdAt), desc(taskAttachments.id))
    .limit(query.limit + 1);
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map(({ cursorTime: _cursorTime, ...row }) => attachment(row)),
    nextCursor:
      rows.length > query.limit && last
        ? encodeCursor({ createdAt: last.cursorTime, id: last.id })
        : null,
    quota: await projectQuota(db, task.projectId),
  };
}

function hasFileSignature(bytes: Buffer, mediaType: AttachmentMediaType): boolean {
  switch (mediaType) {
    case "image/png":
      return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case "image/jpeg":
      return bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
    case "image/gif":
      return ["GIF87a", "GIF89a"].includes(bytes.toString("latin1", 0, 6));
    case "image/webp":
      return (
        bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP"
      );
    case "application/pdf":
      return bytes.toString("latin1", 0, 5) === "%PDF-";
    case "text/plain":
    case "text/csv":
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        return !bytes.includes(0);
      } catch {
        return false;
      }
  }
}

/** Take the exclusive project lock before the task lock, so quota changes cannot overlap. */
async function lockAttachmentProject(tx: Pick<Database, "execute">, actor: Actor, taskRef: string) {
  const task = await findLiveTask(tx, taskRef);
  if (!task) throw missing();
  await lockWritableProject(tx, actor, task.projectId, { mode: "exclusive", missing: missing() });
  return task;
}

export async function uploadAttachment(
  actor: Actor,
  taskRef: string,
  filename: string,
  mediaType: AttachmentMediaType,
  input: Uint8Array,
  db = getDb(),
): Promise<Attachment> {
  requirePermission(actor, "tasks:write");
  if (input.byteLength > getEnv().ATTACHMENT_MAX_FILE_BYTES) throw payloadTooLarge();
  if (input.byteLength === 0) throw invalidRequest(undefined, "Select a non-empty file.");
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (!hasFileSignature(bytes, mediaType))
    throw unsupportedMediaType("The file does not match the attachment media type.");
  return db.transaction(async (tx) => {
    const found = await lockAttachmentProject(tx, actor, taskRef);
    const quota = await projectQuota(tx, found.projectId);
    const task = await findLiveTask(tx, found.id, sql`for share of t`);
    if (!task) throw missing();
    if (bytes.length > quota.limitBytes - quota.usedBytes) throw attachmentQuotaExceeded();
    const [row] = await tx
      .insert(taskAttachments)
      .values({
        taskId: task.id,
        projectId: task.projectId,
        uploaderAccountId: actor.accountId,
        filename,
        mediaType,
        sizeBytes: bytes.length,
        bytes,
      })
      .returning(metadata);
    if (!row) throw new Error("The attachment was not stored.");
    await recordTaskEvent(tx, {
      taskId: task.id,
      actor,
      type: "attachment_added",
      newValue: { attachmentId: row.id, filename },
    });
    return attachment(row);
  });
}

export async function downloadAttachment(
  actor: Actor,
  taskRef: string,
  fileId: string,
  db = getDb(),
) {
  const task = await readableTask(db, actor, taskRef);
  const [file] = await db
    .select({
      bytes: taskAttachments.bytes,
      filename: taskAttachments.filename,
      mediaType: taskAttachments.mediaType,
    })
    .from(taskAttachments)
    .where(and(eq(taskAttachments.taskId, task.id), eq(taskAttachments.id, fileId)));
  if (!file) throw missing();
  return file;
}

export async function removeAttachment(
  actor: Actor,
  taskRef: string,
  fileId: string,
  db = getDb(),
): Promise<void> {
  requirePermission(actor, "tasks:write");
  await db.transaction(async (tx) => {
    const found = await lockAttachmentProject(tx, actor, taskRef);
    const task = await findLiveTask(tx, found.id, sql`for share of t`);
    if (!task) throw missing();
    const [file] = await tx
      .delete(taskAttachments)
      .where(and(eq(taskAttachments.taskId, task.id), eq(taskAttachments.id, fileId)))
      .returning({ id: taskAttachments.id, filename: taskAttachments.filename });
    if (!file) throw missing();
    await recordTaskEvent(tx, {
      taskId: task.id,
      actor,
      type: "attachment_removed",
      oldValue: { attachmentId: file.id, filename: file.filename },
    });
  });
}
