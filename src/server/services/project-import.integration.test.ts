import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { problemSchema } from "@/lib/schemas/problem";
import { previewProjectImportContract } from "@/lib/schemas/project-import";
import type { Actor } from "@/server/auth/actor";
import { apiRequest, createTestAccount, signInCookie, testActor } from "@/server/auth/testing";
import { getDb } from "@/server/db/client";
import { projects } from "@/server/db/schema";
import type * as serverEnv from "@/server/env";
import { ApiError } from "@/server/http/errors";

import { POST as previewRoute } from "../../app/api/v1/project-imports/preview/route";
import { uploadAttachment } from "./attachments";
import { exportProject } from "./project-export";
import { previewProjectImport } from "./project-import";
import { createProject, grantProjectTeamAccess } from "./projects";
import { addTaskLink } from "./task-links";
import { createTask } from "./tasks";
import { createTeam } from "./teams";

const limits = vi.hoisted(() => ({ file: 10 * 1024 * 1024, project: 1024 * 1024 * 1024 }));
vi.mock("@/server/env", async (original) => {
  const env = await original<typeof serverEnv>();
  return {
    ...env,
    getEnv: () => ({
      ...env.getEnv(),
      ATTACHMENT_MAX_FILE_BYTES: limits.file,
      ATTACHMENT_MAX_PROJECT_BYTES: limits.project,
    }),
  };
});

const FILE = new TextEncoder().encode("hello attachment");

beforeEach(() => {
  limits.file = 10 * 1024 * 1024;
  limits.project = 1024 * 1024 * 1024;
});

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("expected a failure");
}

async function person(
  role: "admin" | "manager" | "member",
  name: string,
  email: string,
): Promise<{ accountId: string; actor: Actor }> {
  const account = await createTestAccount({ name, email, role });
  return { accountId: account.id, actor: testActor(account) };
}

async function projectCount(): Promise<number> {
  const rows = await getDb().select({ id: projects.id }).from(projects);
  return rows.length;
}

function fileOf(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value));
}

describe("previewProjectImport", () => {
  it("names a bad version, an oversized file and a project over quota, and creates nothing", async () => {
    const manager = await person("manager", "Mina", "mina@example.com");
    const before = await projectCount();

    const version = await failure(
      previewProjectImport(manager.actor, fileOf({ format: "symdeck.project-export", version: 2 })),
    );
    expect(version).toMatchObject({ status: 400, code: "invalid_request" });
    expect(version.errors?.map((error) => error.path)).toContain("version");
    expect(await projectCount()).toBe(before);

    const project = await createProject(manager.actor, { key: "OPA", name: "Portable" });
    const task = await createTask(manager.actor, project.id, { title: "Ship it" });
    await uploadAttachment(manager.actor, task.id, "evidence.txt", "text/plain", FILE);
    const document = await exportProject(manager.actor, project.id);
    const afterExport = await projectCount();

    limits.file = FILE.byteLength - 1;
    const oversized = await failure(previewProjectImport(manager.actor, fileOf(document)));
    expect(oversized.errors).toEqual([
      expect.objectContaining({ path: "attachments.0.bytesBase64" }),
    ]);

    limits.file = 10 * 1024 * 1024;
    limits.project = FILE.byteLength - 1;
    const quota = await failure(previewProjectImport(manager.actor, fileOf(document)));
    expect(quota.errors).toEqual([expect.objectContaining({ path: "attachments" })]);
    expect(await projectCount()).toBe(afterExport);
  });

  it("requires another key when the destination is taken and keeps external references unresolved", async () => {
    const manager = await person("manager", "Mina", "mina@example.com");
    const project = await createProject(manager.actor, { key: "OPA", name: "Portable" });
    const task = await createTask(manager.actor, project.id, { title: "Ship it" });
    const sibling = await createTask(manager.actor, project.id, { title: "Also" });
    await addTaskLink(manager.actor, task.id, {
      type: "relates_to",
      direction: "outgoing",
      taskId: sibling.id,
    });
    const outside = await createProject(manager.actor, { key: "EXT", name: "Elsewhere" });
    const other = await createTask(manager.actor, outside.id, { title: "Outside" });
    await addTaskLink(manager.actor, task.id, {
      type: "blocks",
      direction: "outgoing",
      taskId: other.id,
    });
    const sameKeyElsewhere = await createProject(manager.actor, { key: "ALT", name: "Alt" });
    const colliding = await createTask(manager.actor, sameKeyElsewhere.id, { title: "Outside" });
    const document = await exportProject(manager.actor, project.id);
    const before = await projectCount();

    const taken = await previewProjectImport(manager.actor, fileOf(document));
    const free = await previewProjectImport(manager.actor, fileOf(document), "NEW");

    expect(taken.destinationKey).toEqual({ value: "OPA", taken: true });
    expect(free.destinationKey).toEqual({ value: "NEW", taken: false });
    expect(taken.links.internal).toEqual(
      document.links.internal.map((link) => ({
        fromTaskId: link.fromTaskId,
        toTaskId: link.toTaskId,
        fromTaskKey: document.tasks.find((task) => task.id === link.fromTaskId)?.key,
        toTaskKey: document.tasks.find((task) => task.id === link.toTaskId)?.key,
        type: link.type,
      })),
    );
    expect(taken.links.internal.map((link) => [link.fromTaskId, link.toTaskId].sort())).toEqual([
      [task.id, sibling.id].sort(),
    ]);
    expect(taken.links.external).toEqual([
      {
        taskId: task.id,
        type: "blocks",
        direction: "outgoing",
        otherTaskKey: other.key,
        otherTaskTitle: "Outside",
        otherProjectKey: "EXT",
      },
    ]);
    expect(JSON.stringify(taken.links.external)).not.toContain(other.id);
    expect(JSON.stringify(taken)).not.toContain(colliding.id);
    expect(await projectCount()).toBe(before);
  });

  it("matches people and teams, leaves unknowns empty, and lists grants apart from identities", async () => {
    const admin = await person("admin", "Ada", "ada@example.com");
    const manager = await person("manager", "Mina", "mina@example.com");
    const project = await createProject(admin.actor, {
      key: "HID",
      name: "Hidden",
      visibility: "restricted",
      directGrantAccountIds: [manager.accountId],
    });
    const team = await createTeam(admin.actor, { name: "Readers" });
    await grantProjectTeamAccess(admin.actor, project.id, team.id);
    const task = await createTask(manager.actor, project.id, { title: "Ship it" });
    await uploadAttachment(manager.actor, task.id, "evidence.txt", "text/plain", FILE);
    const document = await exportProject(manager.actor, project.id);
    const unknown = structuredClone(document);
    const exportedManager = unknown.accounts.find((account) => account.id === manager.accountId);
    if (exportedManager) exportedManager.email = "nobody@example.com";
    const exportedTeam = unknown.teams.find((row) => row.id === team.id);
    if (exportedTeam) exportedTeam.name = "Ghosts";

    const preview = await previewProjectImport(admin.actor, fileOf(unknown));

    expect(preview.identities.accounts).toContainEqual(
      expect.objectContaining({
        sourceAccountId: admin.accountId,
        email: "ada@example.com",
        destinationAccountId: admin.accountId,
      }),
    );
    expect(preview.identities.accounts).toContainEqual(
      expect.objectContaining({
        sourceAccountId: manager.accountId,
        destinationAccountId: null,
      }),
    );
    expect(preview.identities.teams).toEqual([
      expect.objectContaining({ sourceTeamId: team.id, name: "Ghosts", destinationTeamId: null }),
    ]);
    expect(preview.grants.restricted).toBe(true);
    expect(preview.grants.accounts.map((account) => account.sourceAccountId).sort()).toEqual(
      [admin.accountId, manager.accountId].sort(),
    );
    expect(preview.grants.teams).toEqual([
      expect.objectContaining({ sourceTeamId: team.id, destinationTeamId: null }),
    ]);
    expect(preview.grants).not.toBe(preview.identities);
    expect(preview.storage.bytes).toBe(FILE.byteLength);
  });

  it("refuses a member and an agent, and creates nothing", async () => {
    const member = await person("member", "Ned", "ned@example.com");
    const before = await projectCount();
    const bytes = fileOf({ format: "symdeck.project-export", version: 2 });
    const agent: Actor = {
      kind: "agent",
      accountId: member.accountId,
      role: "worker_agent",
      permissions: new Set(["projects:manage"]),
      projectIds: null,
    };

    expect(await failure(previewProjectImport(member.actor, bytes))).toMatchObject({
      status: 403,
      code: "forbidden",
    });
    expect(await failure(previewProjectImport(agent, bytes))).toMatchObject({
      status: 403,
      code: "forbidden",
    });
    expect(await projectCount()).toBe(before);
  });

  it("answers the preview from the export file and does not insert a project", async () => {
    const manager = await person("manager", "Mina", "mina-route@example.com");
    await person("member", "Ned", "ned-route@example.com");
    const project = await createProject(manager.actor, { key: "OPA", name: "Portable" });
    const document = await exportProject(manager.actor, project.id);
    const before = await projectCount();
    const managerCookie = await signInCookie("mina-route@example.com");
    const memberCookie = await signInCookie("ned-route@example.com");

    const refused = await previewRoute(
      apiRequest("POST", previewProjectImportContract.path, {
        cookie: memberCookie,
        body: document,
      }),
    );
    const accepted = await previewRoute(
      apiRequest("POST", `${previewProjectImportContract.path}?destinationKey=NEW`, {
        cookie: managerCookie,
        body: document,
      }),
    );

    expect(refused.status).toBe(403);
    expect(problemSchema.parse(await refused.json()).code).toBe("forbidden");
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({
      destinationKey: { value: "NEW", taken: false },
      source: { key: "OPA" },
    });
    const rows = await getDb()
      .select({ key: projects.key })
      .from(projects)
      .where(eq(projects.key, "NEW"));
    expect(rows).toEqual([]);
    expect(await projectCount()).toBe(before);
  });
});
