import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { activityPageSchema } from "@/lib/schemas/activity";
import { problemSchema } from "@/lib/schemas/problem";
import { projectSchema } from "@/lib/schemas/projects";
import { taskPageSchema } from "@/lib/schemas/tasks";
import {
  apiRequest,
  bearerRequest,
  createTestAccount,
  createTestAgent,
  createTestToken,
  signInCookie,
} from "@/server/auth/testing";
import { getDb } from "@/server/db/client";

import { GET as activity } from "../../../../../../tasks/[taskId]/activity/route";
import { GET as taskDetail } from "../../../../../../tasks/[taskId]/route";
import { POST as createProject } from "../../../../../route";
import { GET as listTasks } from "../../../../tasks/route";
import * as route from "./route";

const configuration = vi.hoisted(() => ({ repositories: {} }));
vi.mock(import("@/server/env"), async (importOriginal) => {
  const env = await importOriginal();
  return {
    ...env,
    getEnv: () => ({ ...env.getEnv(), WORK_ITEM_REPOSITORIES: configuration.repositories }),
  };
});

const path = "/api/v1/projects/OPA/work-items/symdeck/247/reservation";
const context = {
  params: Promise.resolve({ projectId: "OPA", repositoryId: "symdeck", workItemNumber: "247" }),
};
const acquiredSchema = z.object({
  taskId: z.uuid(),
  acquisitionId: z.uuid(),
  expiresAt: z.iso.datetime(),
});

async function setup() {
  await createTestAccount({ email: "manager@example.com", role: "manager" });
  const cookie = await signInCookie("manager@example.com");
  const response = await createProject(
    apiRequest("POST", "/api/v1/projects", { cookie, body: { key: "OPA", name: "Symdeck" } }),
    undefined,
  );
  expect(response.status).toBe(201);
  const project = projectSchema.parse(await response.json());
  configuration.repositories = { symdeck: project.id };
  async function agent(name: string, options: Parameters<typeof createTestAgent>[0] = {}) {
    const account = await createTestAgent({
      name,
      role: "worker_agent",
      scopes: ["projects:read", "tasks:read", "tasks:write"],
      projectIds: [project.id],
      ...options,
    });
    return { ...(await createTestToken(account.id)), accountId: account.id };
  }
  return { agent, cookie };
}

function request(
  token: string,
  method: "POST" | "GET" | "PATCH" | "DELETE",
  body?: unknown,
  url = path,
) {
  return bearerRequest(url, token, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function acquire(token: string, sessionId: string, title = "Reserve work-item") {
  return route.POST(request(token, "POST", { sessionId, title }), context);
}

function release(token: string, body: { sessionId: string; acquisitionId: string }) {
  return route.DELETE(request(token, "DELETE", body), context);
}

async function getTasks(token: string) {
  const response = await listTasks(bearerRequest("/api/v1/projects/OPA/tasks", token), {
    params: Promise.resolve({ projectId: "OPA" }),
  });
  return taskPageSchema.parse(await response.json()).items;
}

async function problem(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(problemSchema.parse(await response.json()).code).toBe(code);
}

async function history(token: string, taskId: string) {
  const response = await activity(bearerRequest(`/api/v1/tasks/${taskId}/activity`, token), {
    params: Promise.resolve({ taskId }),
  });
  expect(response.status).toBe(200);
  return activityPageSchema.parse(await response.json()).items;
}

async function setExpiry(acquisitionId: string, time: Date) {
  await getDb()
    .execute(sql`update work_item_reservations set expires_at = ${time.toISOString()}::timestamptz
      where acquisition_id = ${acquisitionId}`);
}

describe("work-item reservations (WS-247)", () => {
  it("provisions one task when two sessions compete for a new WI", async () => {
    const { agent } = await setup();
    const [first, second] = await Promise.all([agent("First"), agent("Second")]);
    const responses = await Promise.all([
      acquire(first.token, randomUUID()),
      acquire(second.token, randomUUID()),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const winner = responses.find((response) => response.status === 200);
    const loser = responses.find((response) => response.status === 409);
    expect(loser).toBeDefined();
    if (loser) await problem(loser, 409, "work_item_reserved");
    const tasks = await getTasks(first.token);
    expect(tasks).toHaveLength(1);
    expect(acquiredSchema.parse(await winner?.json()).taskId).toBe(tasks[0]?.id);
  });

  it("retries a lost reply with the same acquisition and records it only once", async () => {
    const { agent } = await setup();
    const first = await agent("First");
    const sessionId = randomUUID();
    const created = await acquire(first.token, sessionId, "Original title");
    const acquisition = acquiredSchema.parse(await created.json());
    const retried = await acquire(first.token, sessionId, "Ignored title");
    expect(retried.status).toBe(200);
    expect(acquiredSchema.parse(await retried.json())).toEqual(acquisition);
    expect((await getTasks(first.token)).map(({ title }) => title)).toEqual(["Original title"]);
    expect(await history(first.token, acquisition.taskId)).toMatchObject([
      { type: "created" },
      { type: "reservation_acquired", actor: { id: first.accountId } },
    ]);
  });

  it("inspects, renews and releases a reservation without changing the underlying task", async () => {
    const { agent, cookie } = await setup();
    const first = await agent("First");
    const sessionId = randomUUID();
    const acquired = acquiredSchema.parse(await (await acquire(first.token, sessionId)).json());
    const taskUrl = `/api/v1/tasks/${acquired.taskId}`;
    const detail = () =>
      taskDetail(apiRequest("GET", taskUrl, { cookie }), {
        params: Promise.resolve({ taskId: acquired.taskId }),
      });
    const inspected = await route.GET(apiRequest("GET", path, { cookie }), context);
    expect(inspected.status).toBe(200);
    expect(await inspected.json()).toEqual({
      taskId: acquired.taskId,
      holder: { accountId: first.accountId, name: "First", expiresAt: acquired.expiresAt },
    });
    expect(await (await detail()).json()).toMatchObject({
      version: 1,
      workItemReservation: { accountId: first.accountId, name: "First" },
    });

    await setExpiry(acquired.acquisitionId, new Date(Date.now() + 60_000));
    const key = { acquisitionId: acquired.acquisitionId, sessionId };
    const earliest = Date.now() + 30 * 60_000;
    const renewed = acquiredSchema.parse(
      await (await route.PATCH(request(first.token, "PATCH", key), context)).json(),
    );
    expect(renewed.acquisitionId).toBe(acquired.acquisitionId);
    expect(Date.parse(renewed.expiresAt)).toBeGreaterThanOrEqual(earliest - 2_000);
    expect(Date.parse(renewed.expiresAt)).toBeLessThanOrEqual(Date.now() + 30 * 60_000 + 2_000);
    const released = await release(first.token, key);
    expect(released.status).toBe(204);
    expect(await released.text()).toBe("");
    expect(await (await detail()).json()).toMatchObject({ version: 1, workItemReservation: null });
    expect(await history(first.token, acquired.taskId)).toMatchObject([
      { type: "created" },
      { type: "reservation_acquired", actor: { id: first.accountId } },
      { type: "reservation_renewed", actor: { id: first.accountId } },
      { type: "reservation_released", actor: { id: first.accountId } },
    ]);
    const next = await acquire(first.token, randomUUID());
    expect(next.status).toBe(200);
    expect(acquiredSchema.parse(await next.json()).taskId).toBe(acquired.taskId);
  });

  it("fences stale calls from a session of the same agent after expiry", async () => {
    const { agent } = await setup();
    const first = await agent("First");
    const sessionId = randomUUID();
    const old = acquiredSchema.parse(await (await acquire(first.token, sessionId)).json());
    const oldKey = { acquisitionId: old.acquisitionId, sessionId };
    await problem(await acquire(first.token, randomUUID()), 409, "work_item_reserved");
    await setExpiry(old.acquisitionId, new Date(Date.now() - 60_000));
    expect(await (await route.GET(request(first.token, "GET"), context)).json()).toEqual({
      taskId: old.taskId,
      holder: null,
    });
    await problem(
      await route.PATCH(request(first.token, "PATCH", oldKey), context),
      409,
      "work_item_reservation_lost",
    );
    const nextSession = randomUUID();
    const next = acquiredSchema.parse(await (await acquire(first.token, nextSession)).json());
    expect(next.taskId).toBe(old.taskId);
    expect(next.acquisitionId).not.toBe(old.acquisitionId);
    await problem(await release(first.token, oldKey), 409, "work_item_reservation_lost");
    expect(acquiredSchema.parse(await (await acquire(first.token, nextSession)).json())).toEqual(
      next,
    );
    expect((await history(first.token, old.taskId)).at(-1)).toMatchObject({
      type: "reservation_taken_over",
      actor: { id: first.accountId },
    });
  });

  it("rejects missing permissions, project grants, and repository mappings without provisioning", async () => {
    const { agent, cookie } = await setup();
    const readOnly = await agent("Reader", { scopes: ["tasks:read"] });
    const outside = await agent("Outside", { projectIds: [] });
    const allowed = await agent("Allowed");
    const sessionId = randomUUID();
    await problem(await acquire(readOnly.token, sessionId), 403, "forbidden");
    await problem(await acquire(outside.token, sessionId), 403, "forbidden");
    await problem(
      await route.POST(
        apiRequest("POST", path, { cookie, body: { sessionId, title: "Work" } }),
        context,
      ),
      403,
      "forbidden",
    );
    const unknown = {
      params: Promise.resolve({ projectId: "OPA", repositoryId: "other", workItemNumber: "247" }),
    };
    await problem(
      await route.POST(
        request(
          allowed.token,
          "POST",
          { sessionId, title: "Work" },
          path.replace("symdeck", "other"),
        ),
        unknown,
      ),
      404,
      "not_found",
    );
    expect(await getTasks(allowed.token)).toEqual([]);
  });
});
