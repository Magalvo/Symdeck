import { expect, it } from "vitest";

import { apiRequest, createTestAccount, signInCookie } from "@/server/auth/testing";

import { POST as createTask } from "../../../projects/[projectId]/tasks/route";
import { POST as createProject } from "../../../projects/route";

const taskId = "ATT-1";
const path = `/api/v1/tasks/${taskId}/attachments`;
const task = { params: Promise.resolve({ taskId }) };
const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0a0AAAAASUVORK5CYII=",
    "base64",
  ),
);

type TaskContext = { params: Promise<{ taskId: string }> };
type FileContext = { params: Promise<{ taskId: string; fileId: string }> };

const collection = import.meta.glob<{
  POST: (request: Request, context: TaskContext) => Promise<Response>;
}>("./route.ts");
const files = import.meta.glob<{
  GET: (request: Request, context: FileContext) => Promise<Response>;
}>("./*/route.ts");

async function uploadRequest(cookie: string) {
  const request = apiRequest("POST", `${path}?filename=pixel.png`, {
    cookie,
    headers: { "Content-Type": "image/png" },
  });
  return new Request(request, { body: png });
}

it("lets an editor upload a PNG and an authorized reader download the exact bytes", async () => {
  const loadCollection = collection["./route.ts"];
  const loadDownload = files["./[fileId]/route.ts"];
  expect(loadCollection, "attachment upload route is available").toBeDefined();
  expect(loadDownload, "attachment download route is available").toBeDefined();
  if (!loadCollection || !loadDownload) throw new Error("Missing attachment routes");

  await createTestAccount({ email: "editor@example.com", role: "manager" });
  await createTestAccount({ email: "viewer@example.com", role: "viewer" });
  const editor = await signInCookie("editor@example.com");
  const viewer = await signInCookie("viewer@example.com");
  const project = await createProject(
    apiRequest("POST", "/api/v1/projects", {
      cookie: editor,
      body: { key: "ATT", name: "Attachments" },
    }),
    undefined,
  );
  expect(project.status).toBe(201);
  const createdTask = await createTask(
    apiRequest("POST", "/api/v1/projects/ATT/tasks", {
      cookie: editor,
      body: { title: "Evidence" },
    }),
    { params: Promise.resolve({ projectId: "ATT" }) },
  );
  expect(createdTask.status).toBe(201);

  const { POST } = await loadCollection();
  const response = await POST(await uploadRequest(editor), task);
  expect(response.status).toBe(201);
  const file: { id: string } = await response.json();

  const { GET } = await loadDownload();
  const download = await GET(apiRequest("GET", `${path}/${file.id}`, { cookie: viewer }), {
    params: Promise.resolve({ taskId, fileId: file.id }),
  });
  expect(download.status).toBe(200);
  expect(download.headers.get("content-disposition")).toContain("attachment");
  expect(new Uint8Array(await download.arrayBuffer())).toEqual(png);
});
