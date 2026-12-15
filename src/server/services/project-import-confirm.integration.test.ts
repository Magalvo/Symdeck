import { sql } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { z } from "zod";

import { activityPageSchema } from "@/lib/schemas/activity";
import { submitBugReportRequestSchema } from "@/lib/schemas/bug-reports";
import { projectExportSchema } from "@/lib/schemas/project-export";
import { type ProjectImportConfirmation } from "@/lib/schemas/project-import";
import { projectSchema } from "@/lib/schemas/projects";
import { taskSchema } from "@/lib/schemas/tasks";
import { agentActor } from "@/server/auth/actor";
import {
  apiRequest,
  bearerRequest,
  createTestAccount,
  createTestAgent,
  createTestToken,
  signInCookie,
  testActor,
} from "@/server/auth/testing";
import { getDb } from "@/server/db/client";

import { POST as preview } from "../../app/api/v1/project-imports/preview/route";
import { POST as confirmRoute } from "../../app/api/v1/project-imports/route";
import { POST as exportRoute } from "../../app/api/v1/projects/[projectId]/export/route";
import { GET as getProjectRoute } from "../../app/api/v1/projects/[projectId]/route";
import { GET as activityRoute } from "../../app/api/v1/tasks/[taskId]/activity/route";
import { GET as downloadRoute } from "../../app/api/v1/tasks/[taskId]/attachments/[fileId]/route";
import { GET as taskRoute } from "../../app/api/v1/tasks/[taskId]/route";
import { uploadAttachment } from "./attachments";
import { fileBugReport } from "./bug-reports";
import { createComment } from "./comments";
import { createProject, grantDirectProjectAccess } from "./projects";
import { addTaskLink } from "./task-links";
import { createTask, deleteTask, getTask, updateTask } from "./tasks";
import { addTeamMember, createTeam } from "./teams";

function jsonValue(file: string): unknown {
  return JSON.parse(file) as unknown;
}

const path = "/api/v1/project-imports";
const fileLimit = vi.hoisted(() => ({ value: 10 * 1024 * 1024 }));
vi.mock(import("@/server/env"), async (original) => {
  const env = await original();
  return {
    ...env,
    getEnv: () => ({ ...env.getEnv(), ATTACHMENT_MAX_FILE_BYTES: fileLimit.value }),
  };
});

const previewFingerprint = z.object({ fingerprint: z.string().regex(/^[a-f0-9]{64}$/) });
const projectParams = (projectId: string) => ({ params: Promise.resolve({ projectId }) });

async function setup() {
  const account = await createTestAccount({ email: "importer@example.com", role: "manager" });
  const actor = testActor(account);
  const cookie = await signInCookie("importer@example.com");
  const source = await createProject(actor, {
    key: "SRC",
    name: "Original",
    description: "Portable project",
  });
  return { actor, source, cookie, account };
}

async function exportFile(cookie: string, projectId: string) {
  const response = await exportRoute(
    apiRequest("POST", `/api/v1/projects/${projectId}/export`, { cookie }),
    projectParams(projectId),
  );
  expect(response.status).toBe(200);
  return response.text();
}

async function previewFile(cookie: string, file: string, destinationKey = "COPY") {
  return preview(
    new Request(`http://localhost:3000${path}/preview?destinationKey=${destinationKey}`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: "http://localhost:3000",
        "Content-Type": "application/json",
      },
      body: file,
    }),
  );
}

function confirmRequest(
  cookie: string,
  file: string,
  fingerprint: string,
  destinationKey: string,
  choices: Partial<Pick<ProjectImportConfirmation, "accounts" | "teams" | "grants">> = {},
) {
  return apiRequest("POST", path, {
    cookie,
    body: {
      document: jsonValue(file),
      confirmation: {
        fingerprint,
        destinationKey,
        accounts: [],
        teams: [],
        grants: { accountIds: [], teamIds: [] },
        ...choices,
      },
    },
  });
}
async function confirm(
  cookie: string,
  file: string,
  fingerprint: string,
  destinationKey = "COPY",
  choices?: Partial<Pick<ProjectImportConfirmation, "accounts" | "teams" | "grants">>,
) {
  return confirmRoute(
    confirmRequest(cookie, file, fingerprint, destinationKey, choices),
    undefined,
  );
}
async function lookup(cookie: string, destinationKey: string) {
  return getProjectRoute(
    apiRequest("GET", `/api/v1/projects/${destinationKey}`, { cookie }),
    projectParams(destinationKey),
  );
}

it("confirms a preview and exposes the new project through its normal API", async () => {
  const { source, cookie } = await setup();
  const file = await exportFile(cookie, source.id);
  const result = await previewFile(cookie, file);
  expect(result.status).toBe(200);

  const { fingerprint } = previewFingerprint.parse(await result.json());
  const imported = await confirm(cookie, file, fingerprint);
  expect(imported.status).toBe(201);
  const destination = projectSchema.parse(await imported.json());
  expect(destination).toMatchObject({
    key: "COPY",
    name: "Original",
    description: "Portable project",
  });
  expect(destination.id).not.toBe(source.id);
  const placed = await getProjectRoute(
    apiRequest("GET", "/api/v1/projects/COPY", { cookie }),
    projectParams("COPY"),
  );
  expect(placed.status).toBe(200);
  expect(projectSchema.parse(await placed.json())).toEqual(destination);
});

it("copies attachments, internal links and historical authors while keeping external links as references", async () => {
  const { actor, source, cookie, account } = await setup();
  const task = await createTask(actor, source.id, { title: "Keep me" });
  const related = await createTask(actor, source.id, { title: "Other imported task" });
  const outside = await createProject(actor, { key: "EXT", name: "Outside" });
  const external = await createTask(actor, outside.id, { title: "Outside original" });
  await addTaskLink(actor, task.id, { taskId: related.id, direction: "outgoing", type: "blocks" });
  await addTaskLink(actor, task.id, {
    taskId: external.id,
    direction: "outgoing",
    type: "duplicates",
  });
  await createComment(actor, task.id, { body: "Original comment" });
  await uploadAttachment(actor, task.id, "evidence.txt", "text/plain", Buffer.from("hello"));
  const file = await exportFile(cookie, source.id);
  const { fingerprint } = previewFingerprint.parse(await (await previewFile(cookie, file)).json());

  const response = await confirm(cookie, file, fingerprint);
  expect(response.status).toBe(201);
  const destination = projectSchema.parse(await response.json());
  const copied = projectExportSchema.parse(jsonValue(await exportFile(cookie, destination.id)));
  expect(copied.tasks.map(({ key, title }) => ({ key, title }))).toEqual([
    { key: "COPY-1", title: "Keep me" },
    { key: "COPY-2", title: "Other imported task" },
  ]);
  const [first, second] = copied.tasks;
  expect(first?.id).not.toBe(task.id);
  expect(copied.links.internal).toMatchObject([
    { fromTaskId: first?.id, toTaskId: second?.id, type: "blocks" },
  ]);
  expect(copied.links.external).toMatchObject([
    { taskId: first?.id, otherTaskId: external.id, otherTaskKey: "EXT-1" },
  ]);
  expect(copied.attachments).toMatchObject([{ filename: "evidence.txt", bytesBase64: "aGVsbG8=" }]);
  expect(copied.comments).toMatchObject([
    { taskId: first?.id, body: "Original comment", authorAccountId: first?.reporterAccountId },
  ]);
  expect(copied.accounts).toContainEqual({
    id: first?.reporterAccountId,
    name: account.name,
    kind: "human",
    email: null,
  });
  expect(first?.reporterAccountId).not.toBe(account.id);
  const detail = await taskRoute(apiRequest("GET", "/api/v1/tasks/COPY-1", { cookie }), {
    params: Promise.resolve({ taskId: "COPY-1" }),
  });
  expect(detail.status).toBe(200);
  expect(taskSchema.parse(await detail.json())).toMatchObject({
    reporter: { name: account.name, historical: true },
    links: [{ task: { key: "COPY-2" } }],
    externalReferences: [{ otherTaskKey: "EXT-1", otherTaskTitle: "Outside original" }],
  });

  // An intentional live link can coexist with the preserved reference. Export it once.
  await addTaskLink(actor, "COPY-1", {
    taskId: external.id,
    direction: "outgoing",
    type: "duplicates",
  });
  const reexported = projectExportSchema.parse(jsonValue(await exportFile(cookie, destination.id)));
  expect(reexported.links.external).toMatchObject([
    { taskId: first?.id, otherTaskId: external.id, createdByAccountId: account.id },
  ]);
});

it("round-trips a restricted project with history, a report, a trashed file and no relinked external key", async () => {
  const { actor, cookie, account } = await setup();
  const source = await createProject(actor, {
    key: "LOCKED",
    name: "Restricted",
    visibility: "restricted",
  });
  const task = await createTask(actor, source.id, { title: "Keep me" });
  const trashed = await createTask(actor, source.id, { title: "Trash me", parentId: task.id });
  const top = await createTask(actor, source.id, { title: "Top level" });
  await updateTask(actor, task.id, {
    assigneeAccountId: account.id,
    version: (await getTask(actor, task.id)).version,
  });
  const outside = await createProject(actor, { key: "EXT", name: "Outside" });
  const external = await createTask(actor, outside.id, { title: "Same key elsewhere" });
  await addTaskLink(actor, task.id, {
    taskId: external.id,
    direction: "outgoing",
    type: "duplicates",
  });
  await createComment(actor, task.id, { body: "Original comment" });
  await uploadAttachment(actor, task.id, "evidence.txt", "text/plain", Buffer.from("hello"));
  await uploadAttachment(actor, trashed.id, "gone.txt", "text/plain", Buffer.from("kept"));
  await deleteTask(actor, trashed.id);
  await updateTask(actor, task.id, {
    parentId: top.id,
    version: (await getTask(actor, task.id)).version,
  });
  const agent = await createTestAgent({
    name: "QA Bot",
    scopes: ["projects:read", "tasks:read", "reports:write"],
  });
  await grantDirectProjectAccess(actor, source.id, agent.id);
  await fileBugReport(
    agentActor({
      accountId: agent.id,
      role: "qa_agent",
      projectIds: null,
      scopes: ["projects:read", "tasks:read", "reports:write"],
    }),
    source.id,
    submitBugReportRequestSchema.parse({
      title: "Checkout returns 500",
      fingerprint: "api:/orders:500",
    }),
  );

  const file = await exportFile(cookie, source.id);
  const { fingerprint } = previewFingerprint.parse(await (await previewFile(cookie, file)).json());
  const response = await confirm(cookie, file, fingerprint, "COPY", {
    accounts: [{ sourceId: account.id, destinationId: null }],
  });
  expect(response.status).toBe(201);
  const destination = projectSchema.parse(await response.json());
  const copied = projectExportSchema.parse(jsonValue(await exportFile(cookie, destination.id)));
  const kept = copied.tasks.find((item) => item.title === "Keep me");
  const removed = copied.tasks.find((item) => item.title === "Trash me");
  expect(kept?.key).toBe("COPY-1");
  expect(removed?.key).toBe("COPY-2");
  expect(typeof removed?.deletedAt).toBe("string");
  expect(removed?.parentTaskId).toBe(kept?.id);
  expect(kept?.parentTaskId).toBe(copied.tasks.find(({ title }) => title === "Top level")?.id);
  expect(copied.links.external).toMatchObject([{ taskId: kept?.id, otherTaskKey: "EXT-1" }]);
  expect(copied.bugReports).toHaveLength(1);
  expect(copied.accounts).toContainEqual({
    id: copied.bugReports[0]?.agentAccountId,
    name: "QA Bot",
    kind: "agent",
    email: null,
  });
  expect(copied.grants.directAccountIds).toEqual([account.id]);
  const evidence = copied.attachments.find((item) => item.filename === "evidence.txt");
  expect(copied.attachments).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ filename: "gone.txt", bytesBase64: "a2VwdA==" }),
    ]),
  );
  const downloaded = await downloadRoute(
    apiRequest("GET", `/api/v1/tasks/COPY-1/attachments/${evidence?.id ?? ""}`, { cookie }),
    { params: Promise.resolve({ taskId: "COPY-1", fileId: evidence?.id ?? "" }) },
  );
  expect(downloaded.status).toBe(200);
  expect(await downloaded.text()).toBe("hello");

  const activity = await activityRoute(
    apiRequest("GET", "/api/v1/tasks/COPY-1/activity?limit=100", { cookie }),
    { params: Promise.resolve({ taskId: "COPY-1" }) },
  );
  expect(activity.status).toBe(200);
  const page = activityPageSchema.parse(await activity.json());
  const comment = page.items.find((item) => item.kind === "comment");
  if (comment?.kind !== "comment") throw new Error("The imported task has no comment.");
  expect(comment.comment.body).toBe("Original comment");
  expect(comment.comment.author).toMatchObject({ name: account.name, historical: true });
  const assignment = page.items.find(
    (item) =>
      item.kind === "event" && item.type === "field_changed" && item.field === "assigneeAccountId",
  );
  expect(assignment).toMatchObject({ newValue: { name: account.name, historical: true } });
  const detail = await taskRoute(apiRequest("GET", "/api/v1/tasks/COPY-1", { cookie }), {
    params: Promise.resolve({ taskId: "COPY-1" }),
  });
  const read = taskSchema.parse(await detail.json());
  expect(read.links.map((link) => link.task.key)).not.toContain("EXT-1");
  expect(read.externalReferences).toEqual([
    expect.objectContaining({ otherTaskKey: "EXT-1", otherTaskTitle: "Same key elsewhere" }),
  ]);
});

it("keeps a restricted project restricted and applies only confirmed grants", async () => {
  const { actor, cookie, account } = await setup();
  const assignee = await createTestAccount({ email: "assignee@example.com", role: "member" });
  const reader = await createTestAccount({ email: "reader@example.com", role: "member" });
  const direct = await createTestAccount({ email: "direct@example.com", role: "member" });
  const team = await createTeam(actor, { name: "Readers" });
  await addTeamMember(actor, team.id, { accountId: reader.id });
  const restricted = await createProject(actor, {
    key: "LOCKED",
    name: "Restricted",
    visibility: "restricted",
  });
  await createTask(actor, restricted.id, { title: "Assigned", assigneeAccountId: account.id });
  const file = await exportFile(cookie, restricted.id);
  const { fingerprint } = previewFingerprint.parse(await (await previewFile(cookie, file)).json());

  const noPermission = await signInCookie("assignee@example.com");
  expect((await confirm(noPermission, file, fingerprint)).status).toBe(403);
  const agent = await createTestAgent();
  const { token } = await createTestToken(agent.id);
  expect(
    (await confirmRoute(bearerRequest(path, token, { method: "POST" }), undefined)).status,
  ).toBe(403);

  const response = await confirm(cookie, file, fingerprint, "COPY", {
    accounts: [{ sourceId: account.id, destinationId: assignee.id }],
    grants: { accountIds: [direct.id], teamIds: [team.id] },
  });
  expect(response.status).toBe(201);
  expect((await lookup(noPermission, "COPY")).status).toBe(404);
  expect((await lookup(await signInCookie("reader@example.com"), "COPY")).status).toBe(200);
  expect((await lookup(await signInCookie("direct@example.com"), "COPY")).status).toBe(200);
  const document = projectExportSchema.parse(jsonValue(await exportFile(cookie, "COPY")));
  expect(document.project.visibility).toBe("restricted");
  expect(document.grants.directAccountIds.sort()).toEqual([account.id, direct.id].sort());
  expect(document.grants.teamIds).toEqual([team.id]);
  expect(document.tasks[0]?.assigneeAccountId).toBe(assignee.id);
  const audit = await getDb().execute(sql`select actor_account_id, entity_id
    from audit_log where action = 'project.imported'`);
  expect([...audit]).toEqual([{ actor_account_id: account.id, entity_id: document.project.id }]);
});

it("imports into separate projects concurrently when both map and grant the same team", async () => {
  const { actor, cookie } = await setup();
  const team = await createTeam(actor, { name: "Shared readers" });
  const source = await createProject(actor, {
    key: "LOCKED",
    name: "Restricted",
    visibility: "restricted",
  });
  await createTask(actor, source.id, { title: "Assigned", assigneeTeamId: team.id });
  const file = await exportFile(cookie, source.id);
  const { fingerprint } = previewFingerprint.parse(await (await previewFile(cookie, file)).json());
  const choices = {
    teams: [{ sourceId: team.id, destinationId: team.id }],
    grants: { accountIds: [], teamIds: [team.id] },
  };
  const responses = await Promise.all([
    confirm(cookie, file, fingerprint, "COPY", choices),
    confirm(cookie, file, fingerprint, "COPY2", choices),
  ]);
  expect(responses.map((response) => response.status)).toEqual([201, 201]);
});

it("refuses conflicting task numbers in a schema-valid export and leaves the destination vacant", async () => {
  const { actor, source, cookie } = await setup();
  await createTask(actor, source.id, { title: "First" });
  await createTask(actor, source.id, { title: "Second" });
  const document = projectExportSchema.parse(jsonValue(await exportFile(cookie, source.id)));
  const [first, second] = document.tasks;
  if (!first || !second) throw new Error("Missing source tasks");
  document.tasks = [first, { ...second, number: first.number, key: first.key }];
  const file = JSON.stringify(document);
  const { fingerprint } = previewFingerprint.parse(await (await previewFile(cookie, file)).json());
  expect((await confirm(cookie, file, fingerprint)).status).toBe(400);
  expect((await lookup(cookie, "COPY")).status).toBe(404);
});

it("revalidates the preview and destination and rolls back a late failure before a retry", async () => {
  const { actor, source, cookie } = await setup();
  const task = await createTask(actor, source.id, { title: "Original task" });
  await uploadAttachment(actor, task.id, "evidence.txt", "text/plain", Buffer.from("hello"));
  const file = await exportFile(cookie, source.id);
  const { fingerprint } = previewFingerprint.parse(await (await previewFile(cookie, file)).json());
  const changed = projectExportSchema.parse(jsonValue(file));
  changed.project.name = "Changed export";
  expect((await confirm(cookie, JSON.stringify(changed), fingerprint)).status).toBe(400);
  expect((await lookup(cookie, "COPY")).status).toBe(404);

  fileLimit.value = 4;
  try {
    expect((await confirm(cookie, file, fingerprint)).status).toBe(400);
    expect((await lookup(cookie, "COPY")).status).toBe(404);
  } finally {
    fileLimit.value = 10 * 1024 * 1024;
  }

  await createProject(actor, { key: "TAKEN", name: "Taken" });
  expect((await confirm(cookie, file, fingerprint, "TAKEN")).status).toBe(409);

  await getDb()
    .execute(sql`create function test_fail_import_audit() returns trigger language plpgsql as $$
    begin
      if new.action = 'project.imported' then raise exception 'test import failure'; end if;
      return new;
    end $$`);
  await getDb().execute(sql`create trigger test_fail_import_audit before insert on audit_log
    for each row execute function test_fail_import_audit()`);
  try {
    expect((await confirm(cookie, file, fingerprint)).status).toBe(500);
    expect((await lookup(cookie, "COPY")).status).toBe(404);
    const audit = await getDb().execute(
      sql`select id from audit_log where action = 'project.imported'`,
    );
    expect([...audit]).toEqual([]);
  } finally {
    await getDb().execute(sql`drop trigger test_fail_import_audit on audit_log`);
    await getDb().execute(sql`drop function test_fail_import_audit()`);
  }
  expect((await confirm(cookie, file, fingerprint)).status).toBe(201);
  expect((await lookup(cookie, "COPY")).status).toBe(200);
});
