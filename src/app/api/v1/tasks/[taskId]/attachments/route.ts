import { listAttachmentsContract, uploadAttachmentContract } from "@/lib/schemas/attachments";
import { getEnv } from "@/server/env";
import { json, route } from "@/server/http/route";
import { listAttachments, uploadAttachment } from "@/server/services/attachments";

export const dynamic = "force-dynamic";
export const GET = route(listAttachmentsContract, async ({ params, query }, { actor }) =>
  json(await listAttachments(actor, params.taskId, query)),
);
export const POST = route(
  uploadAttachmentContract,
  async ({ params, query, binary }, { actor }) =>
    json(
      await uploadAttachment(actor, params.taskId, query.filename, binary.mediaType, binary.bytes),
      201,
    ),
  { binaryBodyLimit: () => getEnv().ATTACHMENT_MAX_FILE_BYTES },
);
