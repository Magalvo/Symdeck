import { eq, sql } from "drizzle-orm";
import type { z } from "zod";

import type { FieldError } from "@/lib/schemas/problem";
import type { ProjectExport } from "@/lib/schemas/project-export";
import { projectExportSchema } from "@/lib/schemas/project-export";
import type { ProjectImportPreview } from "@/lib/schemas/project-import";
import { projectImportPreviewSchema } from "@/lib/schemas/project-import";
import type { Actor } from "@/server/auth/actor";
import { requirePermission } from "@/server/auth/actor";
import { type Database, getDb } from "@/server/db/client";
import { projects } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { forbidden, invalidRequest } from "@/server/http/errors";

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

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw invalidRequest(undefined, "The export file is not valid JSON.");
  }
  const documentResult = projectExportSchema.safeParse(parsed);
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
