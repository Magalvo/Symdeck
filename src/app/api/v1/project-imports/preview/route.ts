import { previewProjectImportContract, projectImportBodyLimit } from "@/lib/schemas/project-import";
import { getEnv } from "@/server/env";
import { json, route } from "@/server/http/route";
import { previewProjectImport } from "@/server/services/project-import";

export const dynamic = "force-dynamic";

export const POST = route(
  previewProjectImportContract,
  async ({ query, binary }, { actor }) =>
    json(await previewProjectImport(actor, binary.bytes, query.destinationKey)),
  { binaryBodyLimit: () => projectImportBodyLimit(getEnv().ATTACHMENT_MAX_PROJECT_BYTES) },
);
