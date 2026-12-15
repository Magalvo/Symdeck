import { z } from "zod";

import type { EndpointContract } from "@/lib/openapi/contract";

import { accountKindSchema } from "./account-ref";
import { DEFAULT_ATTACHMENT_PROJECT_BYTES } from "./attachments";
import { TASK_LINK_TYPES } from "./bug-reports";
import {
  PROJECT_EXPORT_FORMAT,
  PROJECT_EXPORT_VERSION,
  projectExportSchema,
} from "./project-export";
import { projectKeySchema, projectSchema, projectVisibilitySchema } from "./projects";

/**
 * The most bytes a preview may read (WS-212). Each attachment is base64 on its own, and a
 * one-byte file takes four characters, so the worst case is four characters per byte of the
 * project quota. The rest of the export document is allowed the project quota again.
 */
export function projectImportBodyLimit(projectBytes: number): number {
  return 5 * projectBytes;
}

/** One byte above the default preview bound, so the example proxy lets the app answer `413`. */
export const DEFAULT_PROJECT_IMPORT_PROXY_BYTES =
  projectImportBodyLimit(DEFAULT_ATTACHMENT_PROJECT_BYTES) + 1;

/** Confirmation carries the export plus at most 512 KiB of choices (WS-213). */
export const PROJECT_IMPORT_CONFIRMATION_BYTES = 512 * 1024;

/** One byte above the default confirmation bound. */
export const DEFAULT_PROJECT_IMPORT_CONFIRM_PROXY_BYTES =
  projectImportBodyLimit(DEFAULT_ATTACHMENT_PROJECT_BYTES) + PROJECT_IMPORT_CONFIRMATION_BYTES + 1;

export const projectImportMediaType = z.enum(["application/json"]);

const accountMatchSchema = z.strictObject({
  sourceAccountId: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  kind: accountKindSchema,
  destinationAccountId: z.uuid().nullable(),
});

const teamMatchSchema = z.strictObject({
  sourceTeamId: z.uuid(),
  name: z.string(),
  destinationTeamId: z.uuid().nullable(),
});

export const projectImportPreviewSchema = z
  .strictObject({
    format: z.literal(PROJECT_EXPORT_FORMAT),
    version: z.literal(PROJECT_EXPORT_VERSION),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    source: z.strictObject({
      key: projectKeySchema,
      name: z.string(),
      visibility: projectVisibilitySchema,
    }),
    destinationKey: z.strictObject({
      value: projectKeySchema,
      taken: z.boolean(),
    }),
    links: z.strictObject({
      internal: z.array(
        z.strictObject({
          fromTaskId: z.uuid(),
          toTaskId: z.uuid(),
          fromTaskKey: z.string(),
          toTaskKey: z.string(),
          type: z.enum(TASK_LINK_TYPES),
        }),
      ),
      external: z.array(
        z.strictObject({
          taskId: z.uuid(),
          type: z.enum(TASK_LINK_TYPES),
          direction: z.enum(["outgoing", "incoming"]),
          otherTaskKey: z.string(),
          otherTaskTitle: z.string(),
          otherProjectKey: projectKeySchema,
        }),
      ),
    }),
    identities: z.strictObject({
      accounts: z.array(accountMatchSchema),
      teams: z.array(teamMatchSchema),
    }),
    grants: z.strictObject({
      restricted: z.boolean(),
      accounts: z.array(accountMatchSchema),
      teams: z.array(teamMatchSchema),
    }),
    storage: z.strictObject({
      bytes: z.int().nonnegative(),
      limitBytes: z.int().positive(),
      fileLimitBytes: z.int().positive(),
    }),
  })
  .meta({ id: "ProjectImportPreview" });

export type ProjectImportPreview = z.infer<typeof projectImportPreviewSchema>;

const MANAGE = {
  kind: "permission",
  permission: "projects:manage",
  sessionOnly: true,
} as const;

export const previewProjectImportQuerySchema = z.strictObject({
  destinationKey: projectKeySchema
    .optional()
    .meta({ description: "The key the new project would use. Defaults to the exported key." }),
});

export const previewProjectImportContract = {
  method: "post",
  path: "/api/v1/project-imports/preview",
  summary: "Preview a project import",
  description:
    "Inspect one project export before creating anything. Reports a taken destination key, " +
    "internal links apart from external references, and suggested matches for people and teams. " +
    "Project grants are reported separately and are not confirmed. Creates no project.",
  access: MANAGE,
  request: {
    query: previewProjectImportQuerySchema,
    binary: {
      mediaType: projectImportMediaType,
      defaultMaxBytes: projectImportBodyLimit(DEFAULT_ATTACHMENT_PROJECT_BYTES),
    },
  },
  responses: {
    200: {
      description: "What an import of this file would have to resolve. Nothing was created.",
      schema: projectImportPreviewSchema,
    },
    400: {
      description:
        "The query, or the export file's format, content or storage, is not valid. " +
        "`errors` names the part.",
      problem: true,
    },
  },
} as const satisfies EndpointContract;

const mappingSchema = z.strictObject({ sourceId: z.uuid(), destinationId: z.uuid().nullable() });
export const projectImportConfirmationSchema = z.strictObject({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  destinationKey: projectKeySchema,
  accounts: z.array(mappingSchema),
  teams: z.array(mappingSchema),
  grants: z.strictObject({ accountIds: z.array(z.uuid()), teamIds: z.array(z.uuid()) }),
});
export type ProjectImportConfirmation = z.infer<typeof projectImportConfirmationSchema>;

export const projectImportPayloadSchema = z.strictObject({
  document: projectExportSchema,
  confirmation: projectImportConfirmationSchema,
});

export const confirmProjectImportContract = {
  method: "post",
  path: "/api/v1/project-imports",
  summary: "Import a complete project",
  description:
    "Creates a project from a previewed export with explicit identity mappings and grants.",
  access: MANAGE,
  request: {
    binary: {
      mediaType: projectImportMediaType,
      defaultMaxBytes:
        projectImportBodyLimit(DEFAULT_ATTACHMENT_PROJECT_BYTES) +
        PROJECT_IMPORT_CONFIRMATION_BYTES,
    },
  },
  responses: {
    201: { description: "The imported project.", schema: projectSchema },
    400: {
      description:
        "The export, preview fingerprint, mapping, grants or attachment storage is invalid.",
      problem: true,
    },
    409: { problems: ["project_key_taken"] },
  },
} as const satisfies EndpointContract;
