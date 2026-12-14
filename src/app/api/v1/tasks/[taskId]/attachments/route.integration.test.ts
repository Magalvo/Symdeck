import { beforeEach, expect, it, vi } from "vitest";

import { activityPageSchema } from "@/lib/schemas/activity";
import { attachmentPageSchema, attachmentSchema } from "@/lib/schemas/attachments";
import { problemSchema } from "@/lib/schemas/problem";
import { apiRequest, createTestAccount, signInCookie } from "@/server/auth/testing";
import type * as serverEnv from "@/server/env";

import { POST as createTask } from "../../../projects/[projectId]/tasks/route";
import { POST as createProject } from "../../../projects/route";
import { GET as activity } from "../activity/route";
import { POST as restoreTask } from "../restore/route";
import { DELETE as trashTask } from "../route";
import { DELETE as remove, GET as download } from "./[fileId]/route";
import { GET as list, POST as upload } from "./route";

const limits = vi.hoisted(() => ({ file: 1024, project: 4096 }));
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
beforeEach(() => {
  limits.file = 1024;
  limits.project = 4096;
});

const taskId = "ATT-1";
const path = `/api/v1/tasks/${taskId}/attachments`;
const task = { params: Promise.resolve({ taskId }) };
const project = { params: Promise.resolve({ projectId: "ATT" }) };
const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0a0AAAAASUVORK5CYII=",
    "base64",
  ),
);

function uploadRequest(
  cookie: string,
  { filename = "pixel.png", bytes = png, mediaType = "image/png", target = path } = {},
) {
  const request = apiRequest("POST", `${target}?filename=${encodeURIComponent(filename)}`, {
    cookie,
    headers: { "Content-Type": mediaType },
  });
  return new Request(request, { body: bytes });
}

async function setup(visibility: "organization" | "restricted" = "organization") {
  await createTestAccount({
    email: "editor@example.com",
    role: "manager",
    name: "Attachment editor",
  });
  await createTestAccount({ email: "viewer@example.com", role: "viewer" });
  const editor = await signInCookie("editor@example.com");
  const viewer = await signInCookie("viewer@example.com");
  const createdProject = await createProject(
    apiRequest("POST", "/api/v1/projects", {
      cookie: editor,
      body: { key: "ATT", name: "Attachments", visibility },
    }),
    undefined,
  );
  expect(createdProject.status).toBe(201);
  const createdTask = await createTask(
    apiRequest("POST", "/api/v1/projects/ATT/tasks", {
      cookie: editor,
      body: { title: "Evidence" },
    }),
    project,
  );
  expect(createdTask.status).toBe(201);
  return { editor, viewer };
}

async function store(cookie: string) {
  const response = await upload(uploadRequest(cookie), task);
  expect(response.status).toBe(201);
  return attachmentSchema.parse(await response.json());
}

function readFile(cookie: string, fileId: string) {
  return download(apiRequest("GET", `${path}/${fileId}`, { cookie }), {
    params: Promise.resolve({ taskId, fileId }),
  });
}

it("lets an editor upload a PNG and an authorized reader download the exact bytes", async () => {
  const { editor, viewer } = await setup();
  const file = await store(editor);
  const answer = await readFile(viewer, file.id);
  expect(answer.status).toBe(200);
  expect(answer.headers.get("content-disposition")).toContain("attachment");
  expect(answer.headers.get("x-content-type-options")).toBe("nosniff");
  expect(new Uint8Array(await answer.arrayBuffer())).toEqual(png);
});

it("refuses a reader's upload and a direct download from outside the restricted project", async () => {
  const organization = await setup();
  expect((await upload(uploadRequest(organization.viewer), task)).status).toBe(403);
  const restricted = await createProject(
    apiRequest("POST", "/api/v1/projects", {
      cookie: organization.editor,
      body: { key: "BOX", name: "Restricted", visibility: "restricted" },
    }),
    undefined,
  );
  expect(restricted.status).toBe(201);
  expect(
    (
      await createTask(
        apiRequest("POST", "/api/v1/projects/BOX/tasks", {
          cookie: organization.editor,
          body: { title: "Private evidence" },
        }),
        { params: Promise.resolve({ projectId: "BOX" }) },
      )
    ).status,
  ).toBe(201);
  const target = "/api/v1/tasks/BOX-1/attachments";
  const created = await upload(uploadRequest(organization.editor, { target }), {
    params: Promise.resolve({ taskId: "BOX-1" }),
  });
  expect(created.status).toBe(201);
  const file = attachmentSchema.parse(await created.json());
  const denied = await download(
    apiRequest("GET", `${target}/${file.id}`, { cookie: organization.viewer }),
    {
      params: Promise.resolve({ taskId: "BOX-1", fileId: file.id }),
    },
  );
  expect(denied.status).toBe(404);
});

it("hides files of a trashed ticket and still charges their bytes against project quota", async () => {
  const { editor } = await setup();
  limits.project = png.byteLength;
  const file = await store(editor);
  expect(
    (await trashTask(apiRequest("DELETE", `/api/v1/tasks/${taskId}`, { cookie: editor }), task))
      .status,
  ).toBe(204);
  expect((await readFile(editor, file.id)).status).toBe(404);
  expect(
    (
      await createTask(
        apiRequest("POST", "/api/v1/projects/ATT/tasks", {
          cookie: editor,
          body: { title: "Another ticket" },
        }),
        project,
      )
    ).status,
  ).toBe(201);
  const second = { params: Promise.resolve({ taskId: "ATT-2" }) };
  const full = await upload(
    uploadRequest(editor, { target: "/api/v1/tasks/ATT-2/attachments" }),
    second,
  );
  expect(full.status).toBe(409);
  expect(problemSchema.parse(await full.json()).code).toBe("attachment_quota_exceeded");
});

it("rejects mismatched and oversized files without consuming quota", async () => {
  const { editor } = await setup();
  limits.file = png.byteLength;
  const bad = await upload(
    uploadRequest(editor, { bytes: new TextEncoder().encode("not a PNG") }),
    task,
  );
  const unsupported = await upload(uploadRequest(editor, { mediaType: "image/svg+xml" }), task);
  const oversized = await upload(
    uploadRequest(editor, { bytes: new Uint8Array(png.byteLength + 1) }),
    task,
  );
  expect([bad.status, unsupported.status, oversized.status]).toEqual([415, 415, 413]);
  const answer = await list(apiRequest("GET", path, { cookie: editor }), task);
  expect(attachmentPageSchema.parse(await answer.json())).toMatchObject({
    items: [],
    quota: { usedBytes: 0 },
  });
  await store(editor);
});

it("does not overspend quota when two uploads arrive concurrently", async () => {
  const { editor } = await setup();
  limits.project = png.byteLength;
  const answers = await Promise.all([
    upload(uploadRequest(editor), task),
    upload(uploadRequest(editor, { filename: "other.png" }), task),
  ]);
  expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
  const answer = await list(apiRequest("GET", path, { cookie: editor }), task);
  const page = attachmentPageSchema.parse(await answer.json());
  expect(page.items).toHaveLength(1);
  expect(page.quota.usedBytes).toBe(png.byteLength);
});

it("attributes the actor and attachment in the task's activity", async () => {
  const { editor, viewer } = await setup();
  const file = await store(editor);
  const answer = await activity(
    apiRequest("GET", `/api/v1/tasks/${taskId}/activity`, { cookie: viewer }),
    task,
  );
  expect(answer.status).toBe(200);
  const page = activityPageSchema.parse(await answer.json());
  const added = page.items.find(
    (item) => item.kind === "event" && item.type === "attachment_added",
  );
  expect(added).toMatchObject({
    actor: { kind: "human", name: "Attachment editor" },
    newValue: { attachmentId: file.id, filename: "pixel.png" },
  });
});

it("removes one attachment, releases quota and refuses its old download URL", async () => {
  const { editor, viewer } = await setup();
  const file = await store(editor);
  const target = `${path}/${file.id}`;

  const removed = await remove(apiRequest("DELETE", target, { cookie: editor }), {
    params: Promise.resolve({ taskId, fileId: file.id }),
  });
  expect(removed.status).toBe(204);
  const answer = await list(apiRequest("GET", path, { cookie: editor }), task);
  expect(attachmentPageSchema.parse(await answer.json())).toMatchObject({
    items: [],
    quota: { usedBytes: 0 },
  });
  expect((await readFile(viewer, file.id)).status).toBe(404);
});

function removeFile(cookie: string, fileId: string, targetTask = taskId) {
  return remove(
    apiRequest("DELETE", `/api/v1/tasks/${targetTask}/attachments/${fileId}`, { cookie }),
    { params: Promise.resolve({ taskId: targetTask, fileId }) },
  );
}

it("refuses a reader, an unrelated task and a repeat removal", async () => {
  const { editor, viewer } = await setup();
  const file = await store(editor);
  expect((await removeFile(viewer, file.id)).status).toBe(403);
  expect(
    (
      await createTask(
        apiRequest("POST", "/api/v1/projects/ATT/tasks", {
          cookie: editor,
          body: { title: "Another ticket" },
        }),
        project,
      )
    ).status,
  ).toBe(201);
  expect((await removeFile(editor, file.id, "ATT-2")).status).toBe(404);
  expect((await readFile(viewer, file.id)).status).toBe(200);
  expect((await removeFile(editor, file.id)).status).toBe(204);
  expect((await removeFile(editor, file.id)).status).toBe(404);
});

it("restores only retained attachments and keeps removal attributed in task activity", async () => {
  const { editor, viewer } = await setup();
  const removed = await store(editor);
  const retained = await store(editor);
  expect((await removeFile(editor, removed.id)).status).toBe(204);
  expect(
    (await trashTask(apiRequest("DELETE", `/api/v1/tasks/${taskId}`, { cookie: editor }), task))
      .status,
  ).toBe(204);
  expect((await readFile(viewer, retained.id)).status).toBe(404);
  expect((await removeFile(editor, retained.id)).status).toBe(404);

  const restored = await restoreTask(
    apiRequest("POST", `/api/v1/tasks/${taskId}/restore`, { cookie: editor }),
    task,
  );
  expect(restored.status).toBe(200);
  const answer = await list(apiRequest("GET", path, { cookie: editor }), task);
  expect(attachmentPageSchema.parse(await answer.json())).toMatchObject({
    items: [{ id: retained.id }],
    quota: { usedBytes: png.byteLength },
  });
  expect((await readFile(viewer, removed.id)).status).toBe(404);
  const download = await readFile(viewer, retained.id);
  expect(download.status).toBe(200);
  expect(new Uint8Array(await download.arrayBuffer())).toEqual(png);

  const history = await activity(
    apiRequest("GET", `/api/v1/tasks/${taskId}/activity`, { cookie: viewer }),
    task,
  );
  expect(history.status).toBe(200);
  const historyPage = activityPageSchema.parse(await history.json());
  const event = historyPage.items.find(
    (item) => item.kind === "event" && item.type === "attachment_removed",
  );
  expect(event).toMatchObject({
    actor: { kind: "human", name: "Attachment editor" },
    oldValue: { attachmentId: removed.id, filename: "pixel.png" },
  });
});
