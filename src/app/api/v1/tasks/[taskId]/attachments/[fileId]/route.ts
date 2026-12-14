import { downloadAttachmentContract, removeAttachmentContract } from "@/lib/schemas/attachments";
import { noContent, route } from "@/server/http/route";
import { downloadAttachment, removeAttachment } from "@/server/services/attachments";

export const dynamic = "force-dynamic";
export const GET = route(downloadAttachmentContract, async ({ params }, { actor }) => {
  const file = await downloadAttachment(actor, params.taskId, params.fileId);
  const name = encodeURIComponent(file.filename).replace(
    /['()*]/g,
    (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase(),
  );
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.mediaType,
      "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
});

export const DELETE = route(removeAttachmentContract, async ({ params }, { actor }) => {
  await removeAttachment(actor, params.taskId, params.fileId);
  return noContent();
});
