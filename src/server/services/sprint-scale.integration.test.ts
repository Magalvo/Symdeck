// Sprints of thousands of tasks (WS-240 tests 1 to 5): starting and completing them, their
// history in order, their live events in order, and frozen totals of a million points.
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { positionsBetween } from "@/lib/position";
import { createTestAccount, testActor } from "@/server/auth/testing";
import { getDb } from "@/server/db/client";
import { taskEvents } from "@/server/db/schema";

import { listColumns } from "./columns";
import { type ProjectEventInput, publishEvents } from "./events";
import { listenForEvents } from "./events-testing";
import { createProject, updateProject } from "./projects";
import { completeSprint, createSprint, getSprint, startSprint } from "./sprints";
import { recordTaskEvents } from "./task-events";
import { createTask } from "./tasks";

const DATES = { startDate: "2026-12-01", endDate: "2026-12-14" };
/** The driver refuses a statement of 65 534 bound parameters or more. */
const DRIVER_LIMIT = 65_534;
/** A completion writes 2 entries of 6 parameters per task: past the limit. */
const MANY = 6_000;
/** A start writes 1 entry (`moved`) of 6 parameters per task: past the limit (deviation 1). */
const MANY_STARTED = 11_000;
const TIMEOUT_MS = 120_000;

async function setup() {
  const manager = testActor(
    await createTestAccount({ name: "Manager", email: "manager@example.com", role: "manager" }),
  );
  await createProject(manager, { key: "OPA", name: "Opanel" });
  const opa = await updateProject(manager, "OPA", { sprintsEnabled: true, version: 1 });
  const [todo, , done] = (await listColumns(manager, "OPA")).items;
  if (!todo || !done) throw new Error("no columns");
  const one = await createSprint(manager, "OPA", { name: "Sprint 1", ...DATES });
  const two = await createSprint(manager, "OPA", { name: "Sprint 2", ...DATES });
  return { manager, opa, todo, done, one, two };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Puts `count` tasks in the sprint's backlog in one insert, in the order of their numbers. */
async function fill(s: Setup, count: number, points: number): Promise<string[]> {
  const keys = JSON.stringify(positionsBetween(null, null, count));
  await getDb().execute(sql`
    insert into tasks (project_id, number, type, title, position, sprint_id, story_points,
      reporter_account_id)
    select ${s.opa.id}, 1000 + n, 'task', 'Task ' || n, ${keys}::jsonb ->> (n - 1), ${s.one.id},
      ${points}, ${s.manager.accountId}
    from generate_series(1, ${count}::int) as n`);
  const rows = await getDb().execute<{ id: string }>(sql`
    select id from tasks where sprint_id = ${s.one.id} order by number`);
  return rows.map((row) => row.id);
}

/** The tasks of a column (or the backlog, `null`) of a sprint, in their order. */
async function placed(columnId: string | null, sprintId: string): Promise<string[]> {
  const rows = await getDb().execute<{ id: string }>(sql`
    select id from tasks
    where sprint_id = ${sprintId}
      and ${columnId === null ? sql`column_id is null` : sql`column_id = ${columnId}`}
    order by position collate "C"`);
  return rows.map((row) => row.id);
}

async function lastEventId(): Promise<number> {
  const [row] = await getDb().execute<{ id: number | null }>(
    sql`select max(id)::int as id from task_events`,
  );
  return row?.id ?? 0;
}

/** The history entries written after `afterId`, in the order they were recorded. */
async function entriesAfter(afterId: number) {
  return getDb()
    .select()
    .from(taskEvents)
    .where(gt(taskEvents.id, afterId))
    .orderBy(asc(taskEvents.id));
}

describe("starting a sprint of 11 000 tasks (WS-240 tests 1 and 3)", () => {
  it(
    "puts every task on the board, with its moved entry in order, and publishes each move in order",
    async () => {
      const s = await setup();
      const ids = await fill(s, MANY_STARTED, 1);
      const before = await lastEventId();

      const listener = await listenForEvents();
      try {
        const started = await startSprint(s.manager, s.one.id, { version: 1 });
        await listener.settle();

        expect(started.state).toBe("active");
        // Test 1: every task at the bottom of the first column, in backlog order.
        expect(await placed(s.todo.id, s.one.id)).toEqual(ids);
        const entries = await entriesAfter(before);
        expect(entries.map((e) => [e.taskId, e.type, e.field, e.oldValue, e.newValue])).toEqual(
          ids.map((id) => [id, "moved", null, { columnId: null }, { columnId: s.todo.id }]),
        );
        // Test 3: one `task.moved` per task, in the tasks' order.
        const moves = listener.events().filter((event) => event.type === "task.moved");
        expect(moves.map((event) => event.entityId)).toEqual(ids);
      } finally {
        await listener.close();
      }
    },
    TIMEOUT_MS,
  );
});

describe("completing a sprint of 6 000 unfinished tasks (WS-240 test 2)", () => {
  it(
    "sends every task to the planned sprint, with its entries and events in order, and counts them all",
    async () => {
      const s = await setup();
      const ids = await fill(s, MANY, 1);
      await startSprint(s.manager, s.one.id, { version: 1 });
      const before = await lastEventId();

      const listener = await listenForEvents();
      try {
        const completed = await completeSprint(s.manager, s.one.id, {
          moveUnfinishedTo: s.two.id,
          version: 2,
        });
        await listener.settle();

        expect(completed.state).toBe("completed");
        expect(completed.progress).toEqual({
          doneTasks: 0,
          totalTasks: MANY,
          donePoints: 0,
          totalPoints: MANY,
          unestimated: 0,
        });
        expect(await placed(null, s.two.id)).toEqual(ids);
        const entries = await entriesAfter(before);
        expect(entries.map((e) => [e.taskId, e.type, e.field, e.oldValue, e.newValue])).toEqual(
          ids.flatMap((id) => [
            [id, "moved", null, { columnId: s.todo.id }, { columnId: null }],
            [id, "field_changed", "sprintId", s.one.id, s.two.id],
          ]),
        );
        const moves = listener.events().filter((event) => event.type === "task.moved");
        expect(moves.map((event) => event.entityId)).toEqual(ids);
      } finally {
        await listener.close();
      }
    },
    TIMEOUT_MS,
  );
});

describe("publishEvents past the driver's limit (WS-240 test 3, deviation 1)", () => {
  it(
    "sends every event in one statement, in the order given",
    async () => {
      const s = await setup();
      const task = await createTask(s.manager, "OPA", { title: "Busy" });
      const count = DRIVER_LIMIT + 1;
      const given: ProjectEventInput[] = Array.from({ length: count }, (_, n) => ({
        type: "task.updated",
        entity: "task",
        projectId: s.opa.id,
        entityId: task.id,
        version: n + 1,
        actorAccountId: s.manager.accountId,
      }));

      const listener = await listenForEvents();
      try {
        await getDb().transaction(async (tx) => {
          await publishEvents(tx, given);
        });
        await listener.settle();

        const versions = listener
          .events()
          .filter((event) => event.entityId === task.id && event.type === "task.updated")
          .map((event) => event.version);
        expect(versions).toEqual(given.map((event) => event.version));
      } finally {
        await listener.close();
      }
    },
    TIMEOUT_MS,
  );
});

describe("a sprint of a million points (WS-240 test 4)", () => {
  it(
    "completes, and its frozen totals read back exactly",
    async () => {
      const s = await setup();
      // 999.5 is the most a task may hold (`tasks_story_points_check`): 1 100 of them pass
      // the old `numeric(7,1)`'s 999 999.9.
      await fill(s, 1_100, 999.5);
      await startSprint(s.manager, s.one.id, { version: 1 });
      await getDb().execute(
        sql`update tasks set column_id = ${s.done.id} where sprint_id = ${s.one.id}`,
      );

      const completed = await completeSprint(s.manager, s.one.id, {
        moveUnfinishedTo: null,
        version: 2,
      });

      const progress = {
        doneTasks: 1_100,
        totalTasks: 1_100,
        donePoints: 1_099_450,
        totalPoints: 1_099_450,
        unestimated: 0,
      };
      expect(completed.progress).toEqual(progress);
      expect((await getSprint(s.manager, s.one.id)).progress).toEqual(progress);
      const [frozen] = await getDb().execute<{ total: string; completed: string }>(sql`
        select total_points::text as total, completed_points::text as completed
        from sprints where id = ${s.one.id}`);
      expect(frozen).toEqual({ total: "1099450.0", completed: "1099450.0" });
    },
    TIMEOUT_MS,
  );
});

describe("recordTaskEvents (WS-240 test 5)", () => {
  it("records many entries of one task in the order given, each value as given", async () => {
    const s = await setup();
    const task = await createTask(s.manager, "OPA", { title: "Busy" });
    const given = Array.from({ length: 300 }, (_, n) => ({
      taskId: task.id,
      actor: n % 3 === 0 ? null : s.manager,
      type: n % 2 === 0 ? ("field_changed" as const) : ("moved" as const),
      ...(n % 2 === 0
        ? { field: "title" as const, oldValue: `t${String(n - 1)}`, newValue: `t${String(n)}` }
        : {}),
      ...(n % 2 === 1 ? { oldValue: { columnId: null }, newValue: { columnId: s.todo.id } } : {}),
    }));

    await getDb().transaction(async (tx) => {
      await recordTaskEvents(tx, given);
    });

    const recorded = await getDb()
      .select()
      .from(taskEvents)
      .where(
        and(eq(taskEvents.taskId, task.id), inArray(taskEvents.type, ["field_changed", "moved"])),
      )
      .orderBy(asc(taskEvents.id));
    expect(
      recorded.map((e) => [e.actorAccountId, e.type, e.field, e.oldValue, e.newValue]),
    ).toEqual(
      given.map((e) => [
        e.actor?.accountId ?? null,
        e.type,
        e.field ?? null,
        e.oldValue ?? null,
        e.newValue ?? null,
      ]),
    );
    const [created] = await getDb()
      .select()
      .from(taskEvents)
      .where(eq(taskEvents.taskId, task.id))
      .orderBy(asc(taskEvents.id))
      .limit(1);
    expect(created?.type).toBe("created");
  });
});
