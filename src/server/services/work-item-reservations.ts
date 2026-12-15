import { and, eq, sql } from "drizzle-orm";

import type {
  AcquireWorkItemRequest,
  ReservationKey,
  WorkItemReference,
} from "@/lib/schemas/work-item-reservations";
import { type Actor, requirePermission } from "@/server/auth/actor";
import { type Database, getDb } from "@/server/db/client";
import { workItemReservations } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import {
  forbidden,
  notFound,
  workItemReservationLost,
  workItemReserved,
} from "@/server/http/errors";

import { publishEvent } from "./events";
import { findProjectRef, lockWritableProject } from "./projects";
import { recordTaskEvent } from "./task-events";
import { createTask, findLiveTask } from "./tasks";
import { findWorkItemHolder } from "./work-item-holder";

const LEASE_MILLISECONDS = 30 * 60 * 1000;

type Executor = Pick<Database, "execute" | "select">;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

function matches(ref: WorkItemReference) {
  return and(
    eq(workItemReservations.repositoryId, ref.repositoryId),
    eq(workItemReservations.workItemNumber, ref.workItemNumber),
  );
}

function reservationNotFound() {
  return notFound("There is no matching repository or work-item task.");
}

function requireRepository(ref: WorkItemReference, projectId: string): void {
  const repositories = getEnv().WORK_ITEM_REPOSITORIES;
  if (
    !Object.hasOwn(repositories, ref.repositoryId) ||
    repositories[ref.repositoryId] !== projectId
  ) {
    throw reservationNotFound();
  }
}

async function reservation(executor: Executor, ref: WorkItemReference) {
  const [row] = await executor.select().from(workItemReservations).where(matches(ref));
  return row;
}

async function clock(executor: Executor): Promise<number> {
  const [row] = await executor.execute<{ milliseconds: number }>(
    sql`select (extract(epoch from clock_timestamp()) * 1000)::float8 as milliseconds`,
  );
  if (!row) throw new Error("PostgreSQL did not return its current time.");
  return row.milliseconds;
}

async function withWritableReservation<T>(
  db: Database,
  actor: Actor,
  ref: WorkItemReference,
  mode: "exclusive" | "shared",
  write: (
    tx: Transaction,
    projectId: string,
    row: Awaited<ReturnType<typeof reservation>>,
    task: Awaited<ReturnType<typeof findLiveTask>>,
  ) => Promise<T>,
): Promise<T> {
  requirePermission(actor, "tasks:write");
  if (actor.kind !== "agent" || actor.role !== "worker_agent") throw forbidden();

  return db.transaction(async (tx) => {
    // Match the project-before-task order of regular task creation and deletion.
    const project = await lockWritableProject(tx, actor, ref.projectId, { mode });
    requireRepository(ref, project.id);
    // The pair is globally unique even if the configured project has changed.
    await tx.execute(sql`
      select pg_advisory_xact_lock(hashtextextended(
        ${`work-item:${ref.repositoryId}:${String(ref.workItemNumber)}`}, 0))`);
    const row = await reservation(tx, ref);
    const task = row && (await findLiveTask(tx, row.taskId, sql`for update of t`));
    if (row && task?.projectId !== project.id) throw reservationNotFound();
    return write(tx, project.id, row, task);
  });
}

function notify(
  tx: Transaction,
  actor: Actor,
  task: { id: string; projectId: string; version: number },
) {
  // The detail and activity consumers already handle same-version task invalidations.
  return publishEvent(tx, {
    type: "task.updated",
    entity: "task",
    entityId: task.id,
    projectId: task.projectId,
    version: task.version,
    actorAccountId: actor.accountId,
  });
}

export async function acquireWorkItem(
  actor: Actor,
  ref: WorkItemReference,
  input: AcquireWorkItemRequest,
  db: Database = getDb(),
) {
  return withWritableReservation(db, actor, ref, "exclusive", async (tx, projectId, row, task) => {
    const now = await clock(tx);
    if (row?.expiresAt && row.expiresAt.getTime() > now && row.acquisitionId) {
      if (row.accountId !== actor.accountId || row.sessionId !== input.sessionId)
        throw workItemReserved();
      return {
        taskId: row.taskId,
        acquisitionId: row.acquisitionId,
        expiresAt: row.expiresAt.toISOString(),
      };
    }

    const taskId =
      row?.taskId ??
      (
        await createTask(
          actor,
          projectId,
          {
            title: input.title,
            description: input.description,
          },
          tx,
        )
      ).id;
    const acquisitionId = crypto.randomUUID();
    const expiresAt = new Date((row ? now : await clock(tx)) + LEASE_MILLISECONDS);
    const holder = {
      accountId: actor.accountId,
      sessionId: input.sessionId,
      acquisitionId,
      expiresAt,
    };
    if (row) {
      await tx.update(workItemReservations).set(holder).where(matches(ref));
    } else {
      await tx.insert(workItemReservations).values({
        repositoryId: ref.repositoryId,
        workItemNumber: ref.workItemNumber,
        taskId,
        ...holder,
      });
    }
    await recordTaskEvent(tx, {
      taskId,
      actor,
      type: row ? "reservation_taken_over" : "reservation_acquired",
      newValue: { expiresAt: expiresAt.toISOString() },
    });
    if (task) await notify(tx, actor, task);
    return {
      taskId,
      acquisitionId,
      expiresAt: expiresAt.toISOString(),
    };
  });
}

export async function inspectWorkItem(
  actor: Actor,
  ref: WorkItemReference,
  db: Database = getDb(),
) {
  requirePermission(actor, "tasks:read");
  const project = await findProjectRef(db, actor, ref.projectId);
  if (!project) throw reservationNotFound();
  requireRepository(ref, project.id);

  const row = await reservation(db, ref);
  const task = row && (await findLiveTask(db, row.taskId));
  if (task?.projectId !== project.id) throw reservationNotFound();
  return { taskId: task.id, holder: await findWorkItemHolder(db, task.id) };
}

async function changeWorkItem(
  db: Database,
  actor: Actor,
  ref: WorkItemReference,
  key: ReservationKey,
  action: "renew" | "release",
) {
  return withWritableReservation(db, actor, ref, "shared", async (tx, _projectId, row, task) => {
    if (!row || !task) throw reservationNotFound();
    const now = await clock(tx);
    if (
      row.accountId !== actor.accountId ||
      row.sessionId !== key.sessionId ||
      row.acquisitionId !== key.acquisitionId ||
      !row.expiresAt ||
      row.expiresAt.getTime() <= now
    ) {
      throw workItemReservationLost();
    }
    const expiresAt = action === "renew" ? new Date(now + LEASE_MILLISECONDS) : null;
    await tx
      .update(workItemReservations)
      .set(
        expiresAt
          ? { expiresAt }
          : { accountId: null, sessionId: null, acquisitionId: null, expiresAt: null },
      )
      .where(matches(ref));
    await recordTaskEvent(tx, {
      taskId: task.id,
      actor,
      type: expiresAt ? "reservation_renewed" : "reservation_released",
      oldValue: { expiresAt: row.expiresAt.toISOString() },
      newValue: expiresAt && { expiresAt: expiresAt.toISOString() },
    });
    await notify(tx, actor, task);
    return { taskId: task.id, expiresAt };
  });
}

export async function renewWorkItem(
  actor: Actor,
  ref: WorkItemReference,
  key: ReservationKey,
  db: Database = getDb(),
) {
  const { taskId, expiresAt } = await changeWorkItem(db, actor, ref, key, "renew");
  if (!expiresAt) throw new Error("A renewal must return its expiry.");
  return { taskId, acquisitionId: key.acquisitionId, expiresAt: expiresAt.toISOString() };
}

export async function releaseWorkItem(
  actor: Actor,
  ref: WorkItemReference,
  key: ReservationKey,
  db: Database = getDb(),
) {
  await changeWorkItem(db, actor, ref, key, "release");
}
