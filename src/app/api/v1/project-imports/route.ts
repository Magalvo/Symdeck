import {
  confirmProjectImportContract,
  PROJECT_IMPORT_CONFIRMATION_BYTES,
  projectImportBodyLimit,
} from "@/lib/schemas/project-import";
import { getEnv } from "@/server/env";
import { json, route } from "@/server/http/route";
import { confirmProjectImport } from "@/server/services/project-import";

export const dynamic = "force-dynamic";

export const POST = route(
  confirmProjectImportContract,
  async ({ binary }, { actor }) => json(await confirmProjectImport(actor, binary.bytes), 201),
  {
    binaryBodyLimit: () =>
      projectImportBodyLimit(getEnv().ATTACHMENT_MAX_PROJECT_BYTES) +
      PROJECT_IMPORT_CONFIRMATION_BYTES,
  },
);
