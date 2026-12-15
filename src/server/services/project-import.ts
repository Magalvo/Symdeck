import { createHash } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import type { z } from "zod";

import type { FieldError } from "@/lib/schemas/problem";
import type { ProjectExport } from "@/lib/schemas/project-export";
import { projectExportSchema } from "@/lib/schemas/project-export";
import type { ProjectImportPreview } from "@/lib/schemas/project-import";
import {
  PROJECT_IMPORT_CONFIRMATION_BYTES,
  projectImportBodyLimit,
  projectImportPayloadSchema,
  projectImportPreviewSchema,
} from "@/lib/schemas/project-import";
import { type Project, projectSchema } from "@/lib/schemas/projects";
import type { Actor } from "@/server/auth/actor";
import { requirePermission } from "@/server/auth/actor";
import { type Database, getDb } from "@/server/db/client";
import { FOREIGN_KEY_VIOLATION, hasPostgresCode, UNIQUE_VIOLATION } from "@/server/db/errors";
import { projects } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { forbidden, invalidRequest, payloadTooLarge, projectKeyTaken } from "@/server/http/errors";

import { recordAudit } from "./audit";
import { importProjectData, resolveImportChoices } from "./project-import-data";
import { grantProjectAccess, grantProjectTeamAccess } from "./projects";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

function fieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.flatMap((issue): FieldError[] => {
    if (issue.code === "unrecognized_keys") {
      return issue.keys.map((key) => ({
        path: [...issue.path, key].map(String).join("."),
        message: "Unknown field",
      }));
    }
    return [{ path: issue.path.map(String).join("."), message: issue.message }];
  });
}

/** Canonical base64, the form an export writes. Anything else is not the file's content. */
function decodeBase64(value: string): Buffer | undefined {
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return undefined;
  const bytes = Buffer.from(value, "base64");
  return bytes.toString("base64") === value ? bytes : undefined;
}

function attachmentBytes(document: ProjectExport): number {
  const { ATTACHMENT_MAX_FILE_BYTES, ATTACHMENT_MAX_PROJECT_BYTES } = getEnv();
  let total = 0;
  for (const [index, attachment] of document.attachments.entries()) {
    const bytes = decodeBase64(attachment.bytesBase64);
    const path = `attachments.${String(index)}`;
    if (bytes === undefined) {
      throw invalidRequest([
        { path: `${path}.bytesBase64`, message: "The file is not valid base64." },
      ]);
    }
    if (bytes.length !== attachment.sizeBytes) {
      throw invalidRequest([
        { path: `${path}.sizeBytes`, message: "The file's size does not match its contents." },
      ]);
    }
    if (bytes.length > ATTACHMENT_MAX_FILE_BYTES) {
      throw invalidRequest([
        { path: `${path}.bytesBase64`, message: "The file exceeds the per-file limit." },
      ]);
    }
    total += bytes.length;
  }
  if (total > ATTACHMENT_MAX_PROJECT_BYTES) {
    throw invalidRequest([
      { path: "attachments", message: "The files exceed the project storage limit." },
    ]);
  }
  return total;
}

async function accountsByEmail(tx: Tx, emails: readonly string[]): Promise<Map<string, string>> {
  if (emails.length === 0) return new Map();
  const rows = await tx.execute<{ id: string; email: string }>(sql`
    select id, lower(email) as email from accounts
    where email is not null and lower(email) in (${sql.join(
      emails.map((email) => sql`${email}`),
      sql`, `,
    )})`);
  return new Map(rows.map((row) => [row.email, row.id]));
}

async function teamsByName(tx: Tx, names: readonly string[]): Promise<Map<string, string>> {
  if (names.length === 0) return new Map();
  const rows = await tx.execute<{ id: string; name: string }>(sql`
    select id, lower(name) as name from teams
    where lower(name) in (${sql.join(
      names.map((name) => sql`${name}`),
      sql`, `,
    )})`);
  return new Map(rows.map((row) => [row.name, row.id]));
}

/**
 * What importing `bytes` would have to resolve. Creates nothing (WS-212).
 * `destinationKey` is the key the new project would use; omitted, it is the exported key.
 */
export async function previewProjectImport(
  actor: Actor,
  bytes: Uint8Array,
  destinationKey?: string,
  db: Database = getDb(),
): Promise<ProjectImportPreview> {
  if (actor.kind !== "human") throw forbidden();
  requirePermission(actor, "projects:manage");

  const documentResult = projectExportSchema.safeParse(parseJson(bytes));
  if (!documentResult.success) throw invalidRequest(fieldErrors(documentResult.error));
  const document = documentResult.data;
  const storedBytes = attachmentBytes(document);

  return db.transaction(async (tx) => {
    const key = destinationKey ?? document.project.key;
    const [existing] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.key, key));
    const emails = [
      ...new Set(
        document.accounts.flatMap((account) =>
          account.email === null ? [] : [account.email.toLowerCase()],
        ),
      ),
    ];
    const teamNames = [...new Set(document.teams.map((team) => team.name.toLowerCase()))];
    const accountsByEmailAddress = await accountsByEmail(tx, emails);
    const teamsByLowerName = await teamsByName(tx, teamNames);
    const accountsById = new Map(document.accounts.map((account) => [account.id, account]));
    const teamsById = new Map(document.teams.map((team) => [team.id, team]));
    const taskKeys = new Map(document.tasks.map((task) => [task.id, task.key]));

    function taskKey(taskId: string): string {
      const key = taskKeys.get(taskId);
      if (key === undefined) {
        throw invalidRequest([
          { path: "links.internal", message: "A link names an unknown task." },
        ]);
      }
      return key;
    }

    function accountMatch(sourceAccountId: string) {
      const account = accountsById.get(sourceAccountId);
      if (account === undefined) {
        throw invalidRequest([
          { path: "grants.directAccountIds", message: "A grant names an unknown account." },
        ]);
      }
      return {
        sourceAccountId: account.id,
        name: account.name,
        email: account.email,
        kind: account.kind,
        destinationAccountId:
          account.email === null
            ? null
            : (accountsByEmailAddress.get(account.email.toLowerCase()) ?? null),
      };
    }

    function teamMatch(sourceTeamId: string) {
      const team = teamsById.get(sourceTeamId);
      if (team === undefined) {
        throw invalidRequest([
          { path: "grants.teamIds", message: "A grant names an unknown team." },
        ]);
      }
      return {
        sourceTeamId: team.id,
        name: team.name,
        destinationTeamId: teamsByLowerName.get(team.name.toLowerCase()) ?? null,
      };
    }

    return projectImportPreviewSchema.parse({
      format: document.format,
      version: document.version,
      fingerprint: fingerprint(document),
      source: {
        key: document.project.key,
        name: document.project.name,
        visibility: document.project.visibility,
      },
      destinationKey: { value: key, taken: existing !== undefined },
      links: {
        internal: document.links.internal.map((link) => ({
          fromTaskId: link.fromTaskId,
          toTaskId: link.toTaskId,
          fromTaskKey: taskKey(link.fromTaskId),
          toTaskKey: taskKey(link.toTaskId),
          type: link.type,
        })),
        external: document.links.external.map((link) => ({
          taskId: link.taskId,
          type: link.type,
          direction: link.direction,
          otherTaskKey: link.otherTaskKey,
          otherTaskTitle: link.otherTaskTitle,
          otherProjectKey: link.otherProjectKey,
        })),
      },
      identities: {
        accounts: document.accounts.map((account) => accountMatch(account.id)),
        teams: document.teams.map((team) => teamMatch(team.id)),
      },
      grants: {
        restricted: document.project.visibility === "restricted",
        accounts: document.grants.directAccountIds.map((id) => accountMatch(id)),
        teams: document.grants.teamIds.map((id) => teamMatch(id)),
      },
      storage: {
        bytes: storedBytes,
        limitBytes: getEnv().ATTACHMENT_MAX_PROJECT_BYTES,
        fileLimitBytes: getEnv().ATTACHMENT_MAX_FILE_BYTES,
      },
    });
  });
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw invalidRequest(undefined, "The export file is not valid JSON.");
  }
}

function fingerprint(document: ProjectExport): string {
  return createHash("sha256").update(JSON.stringify(document)).digest("hex");
}

export async function confirmProjectImport(
  actor: Actor,
  bytes: Uint8Array,
  db: Database = getDb(),
): Promise<Project> {
  if (actor.kind !== "human") throw forbidden();
  requirePermission(actor, "projects:manage");

  const parsed = projectImportPayloadSchema.safeParse(parseJson(bytes));
  if (!parsed.success) throw invalidRequest(fieldErrors(parsed.error));
  const { document, confirmation } = parsed.data;
  if (
    Buffer.byteLength(JSON.stringify(confirmation)) > PROJECT_IMPORT_CONFIRMATION_BYTES ||
    Buffer.byteLength(JSON.stringify(document)) >
      projectImportBodyLimit(getEnv().ATTACHMENT_MAX_PROJECT_BYTES)
  ) {
    throw payloadTooLarge();
  }
  if (fingerprint(document) !== confirmation.fingerprint) {
    throw invalidRequest([
      { path: "confirmation.fingerprint", message: "Preview this export before confirming." },
    ]);
  }
  attachmentBytes(document);

  return db
    .transaction(async (tx) => {
      const choices = await resolveImportChoices(tx, document, confirmation);
      const source = document.project;
      const [project] = await tx
        .insert(projects)
        .values({
          key: confirmation.destinationKey,
          name: source.name,
          description: source.description,
          visibility: source.visibility,
          sprintsEnabled: source.sprintsEnabled,
          archivedAt: source.archivedAt === null ? null : new Date(source.archivedAt),
          nextTaskNumber: source.nextTaskNumber,
          version: source.version,
          createdAt: new Date(source.createdAt),
          updatedAt: new Date(source.updatedAt),
          triageTeamId: choices.team(source.triageTeamId),
        })
        .onConflictDoNothing({ target: projects.key })
        .returning();
      if (!project) throw projectKeyTaken();

      await importProjectData(tx, project.id, project.key, document, choices);

      if (source.visibility === "restricted") {
        const accountIds = [...new Set([actor.accountId, ...confirmation.grants.accountIds])];
        await grantProjectAccess(
          tx,
          actor,
          project.id,
          accountIds,
          "confirmation.grants.accountIds",
        );
        for (const teamId of [...new Set(confirmation.grants.teamIds)].sort()) {
          await grantProjectTeamAccess(actor, project.id, teamId, tx);
        }
      }

      await recordAudit(tx, {
        actor,
        action: "project.imported",
        entity: "project",
        entityId: project.id,
        data: { key: project.key, sourceKey: source.key },
      });
      const {
        id,
        key,
        name,
        description,
        sprintsEnabled,
        archivedAt,
        version,
        createdAt,
        updatedAt,
      } = project;
      return projectSchema.parse({
        id,
        key,
        name,
        description,
        sprintsEnabled,
        version,
        archivedAt: archivedAt?.toISOString() ?? null,
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
      });
    })
    .catch((failure: unknown) => {
      // Invalid archive rows can pass structural validation and still violate data constraints.
      const rejectedData = [
        UNIQUE_VIOLATION,
        FOREIGN_KEY_VIOLATION,
        "23514",
        "23502",
        "22003",
        "22021",
      ];
      if (rejectedData.some((code) => hasPostgresCode(failure, code))) {
        throw invalidRequest([
          { path: "document", message: "The export contains inconsistent project data." },
        ]);
      }
      throw failure;
    });
}
