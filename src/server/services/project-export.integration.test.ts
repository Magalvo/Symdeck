import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import type { Actor } from "@/server/auth/actor";
import { createTestAccount, testActor } from "@/server/auth/testing";
import { getDb } from "@/server/db/client";
import { auditLog, credentials, sessions } from "@/server/db/schema";
import { ApiError } from "@/server/http/errors";

import { uploadAttachment } from "./attachments";
import { createComment } from "./comments";
import { createLabel } from "./labels";
import { exportProject } from "./project-export";
import { createProject, grantProjectTeamAccess, updateProject } from "./projects";
import { createSprint } from "./sprints";
import { addTaskLink } from "./task-links";
import { createTask, deleteTask, updateTask } from "./tasks";
import { createTeam } from "./teams";
import { updateTriage } from "./triage";

const FILE = new TextEncoder().encode("hello attachment");
const OUTSIDE_BODY = "outside-body-must-stay-out";
const SESSION_TOKEN = "session-secret-not-for-export";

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

describe("exportProject", () => {
  it("returns the project's work, history, external reference and attachment bytes", async () => {
    const manager = await person("manager", "Mina", "mina@example.com");
    const created = await createProject(manager.actor, {
      key: "OPA",
      name: "Portable",
      description: "Keep this.",
    });
    const project = await updateProject(manager.actor, created.id, {
      sprintsEnabled: true,
      version: created.version,
    });
    const team = await createTeam(manager.actor, { name: "Platform" });
    await updateTriage(manager.actor, project.id, {
      triageTeamId: team.id,
      rules: { frontend: team.id },
      version: project.version,
    });
    const label = await createLabel(manager.actor, project.id, { name: "Urgent", colour: "red" });
    const sprint = await createSprint(manager.actor, project.id, {
      name: "Week",
      startDate: "2026-12-01",
      endDate: "2026-12-14",
    });
    const former = await person("member", "Former", "former@example.com");
    const task = await createTask(manager.actor, project.id, { title: "Ship it" });
    const labeled = await updateTask(manager.actor, task.id, {
      labelIds: [label.id],
      sprintId: sprint.id,
      version: task.version,
    });
    const assigned = await updateTask(manager.actor, task.id, {
      assigneeAccountId: former.accountId,
      version: labeled.version,
    });
    await updateTask(manager.actor, task.id, {
      assigneeAccountId: null,
      version: assigned.version,
    });
    await createComment(manager.actor, task.id, { body: "A note" });
    const attachment = await uploadAttachment(
      manager.actor,
      task.id,
      "evidence.txt",
      "text/plain",
      FILE,
    );
    const gone = await createTask(manager.actor, project.id, { title: "Gone" });
    await deleteTask(manager.actor, gone.id);

    const outside = await createProject(manager.actor, { key: "EXT", name: "Elsewhere" });
    const other = await createTask(manager.actor, outside.id, {
      title: "Outside",
      description: OUTSIDE_BODY,
    });
    await addTaskLink(manager.actor, task.id, {
      type: "blocks",
      direction: "outgoing",
      taskId: other.id,
    });

    const document = await exportProject(manager.actor, project.key);
    const serialized = JSON.stringify(document);

    expect(document.format).toBe("symdeck.project-export");
    expect(document.version).toBe(1);
    expect(document.project).toMatchObject({
      id: project.id,
      key: "OPA",
      name: "Portable",
      description: "Keep this.",
      visibility: "organization",
      sprintsEnabled: true,
      triageTeamId: team.id,
    });
    expect(document.columns.map((column) => column.name)).toEqual(["To do", "In progress", "Done"]);
    expect(document.tasks.map((row) => row.title).sort()).toEqual(["Gone", "Ship it"]);
    expect(document.tasks.find((row) => row.title === "Gone")?.deletedAt).not.toBeNull();
    expect(document.comments.map((comment) => comment.body)).toEqual(["A note"]);
    expect(document.events.some((event) => event.type === "created")).toBe(true);
    expect(document.labels.map((row) => row.name)).toEqual(["Urgent"]);
    expect(document.taskLabels).toEqual([{ taskId: task.id, labelId: label.id }]);
    expect(document.sprints.map((row) => row.name)).toEqual(["Week"]);
    expect(document.routingRules).toEqual([{ originLayer: "frontend", teamId: team.id }]);
    expect(document.links.internal).toEqual([]);
    expect(document.links.external).toEqual([
      expect.objectContaining({
        type: "blocks",
        direction: "outgoing",
        taskId: task.id,
        otherTaskKey: other.key,
        otherTaskTitle: "Outside",
        otherProjectKey: "EXT",
      }),
    ]);
    expect(serialized).not.toContain(OUTSIDE_BODY);
    expect(document.attachments).toEqual([
      expect.objectContaining({
        id: attachment.id,
        taskId: task.id,
        filename: "evidence.txt",
        mediaType: "text/plain",
      }),
    ]);
    expect(Buffer.from(document.attachments[0]?.bytesBase64 ?? "", "base64")).toEqual(
      Buffer.from(FILE),
    );
    expect(document.tasks.find((row) => row.title === "Ship it")?.assigneeAccountId).toBeNull();
    expect(document.accounts).toContainEqual(
      expect.objectContaining({ id: manager.accountId, name: "Mina", email: "mina@example.com" }),
    );
    expect(document.accounts).toContainEqual(
      expect.objectContaining({
        id: former.accountId,
        name: "Former",
        email: "former@example.com",
      }),
    );
    expect(document.teams).toEqual([expect.objectContaining({ id: team.id, name: "Platform" })]);
  });

  it("refuses a reader and hides a restricted project the manager cannot reach", async () => {
    const manager = await person("manager", "Mina", "mina@example.com");
    const member = await person("member", "Ned", "ned@example.com");
    const outsider = await person("manager", "Otto", "otto@example.com");
    const open = await createProject(manager.actor, { key: "OPA", name: "Portable" });
    await createProject(manager.actor, {
      key: "HID",
      name: "Hidden",
      visibility: "restricted",
    });

    const reader = await failure(exportProject(member.actor, open.id));
    const hidden = await failure(exportProject(outsider.actor, "HID"));

    expect(reader).toMatchObject({ status: 403, code: "forbidden" });
    expect(hidden).toMatchObject({ status: 404, code: "not_found" });
  });

  it("leaves credentials and sessions out of the document", async () => {
    const manager = await person("manager", "Mina", "mina@example.com");
    const project = await createProject(manager.actor, { key: "OPA", name: "Portable" });
    const [credential] = await getDb()
      .select({ passwordHash: credentials.passwordHash })
      .from(credentials)
      .where(eq(credentials.accountId, manager.accountId));
    await getDb()
      .insert(sessions)
      .values({
        accountId: manager.accountId,
        token: SESSION_TOKEN,
        expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      });

    const serialized = JSON.stringify(await exportProject(manager.actor, project.id));

    expect(credential?.passwordHash).toEqual(expect.any(String));
    expect(serialized).not.toContain(credential?.passwordHash ?? "");
    expect(serialized).not.toContain(SESSION_TOKEN);
  });

  it("records the acting account and the project", async () => {
    const manager = await person("manager", "Mina", "mina@example.com");
    const project = await createProject(manager.actor, { key: "OPA", name: "Portable" });

    await exportProject(manager.actor, project.id);

    const entries = await getDb()
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "project.exported"));
    expect(entries).toEqual([
      expect.objectContaining({
        actorAccountId: manager.accountId,
        entity: "project",
        entityId: project.id,
        data: { key: "OPA" },
      }),
    ]);
  });

  it("includes a restricted project's grants for a manager who can reach it", async () => {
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

    const document = await exportProject(manager.actor, project.id);

    expect(document.project.visibility).toBe("restricted");
    expect(document.grants.directAccountIds.sort()).toEqual(
      [admin.accountId, manager.accountId].sort(),
    );
    expect(document.grants.teamIds).toEqual([team.id]);
    expect(document.teams.map((row) => row.id)).toContain(team.id);
  });
});
