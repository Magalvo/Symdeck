// The board's live sync at its commands and its API port (WS-162): the policy cases of the
// hook's tests, moved one for one under their names, and the orderings WT-18 decision 7
// adds. Every answer is released by the test, in the order it chooses.
import { describe, expect, it, vi } from "vitest";

import { ApiFailure } from "@/lib/api-client";
import { translatorFor } from "@/lib/i18n";
import type { Column } from "@/lib/schemas/columns";
import { type ProjectEvent, projectEventSchema } from "@/lib/schemas/events";
import type { ProblemCode } from "@/lib/schemas/problem";
import type { TaskSummary } from "@/lib/schemas/tasks";

import { createBoardSync } from "./board-sync";
import { type FakeBoardPort, fakeBoardPort, settle } from "./fake-board-port";
import type { Board } from "./moves";
import { bugLabel, doing, done, full, PROJECT_ID, ref, task, todo, uiLabel } from "./test-data";

const t1 = task(1, todo.id);
const t2 = task(2, todo.id, { version: 4 });
const t3 = task(3, doing.id);

function keys(board: Board, columnId: string): string[] {
  return (board[columnId] ?? []).map((item) => item.key);
}

/** Every card is in the column its own `columnId` names. */
function consistent(board: Board): boolean {
  return Object.entries(board).every(([columnId, items]) =>
    items.every((item) => item.columnId === columnId),
  );
}

function event(type: ProjectEvent["type"], entityId: string, version: number | null) {
  const entity = type.split(".")[0];
  return projectEventSchema.parse({
    id: crypto.randomUUID(),
    type,
    projectId: PROJECT_ID,
    entity,
    entityId: type === "project.changed" ? PROJECT_ID : entityId,
    version,
    actorAccountId: "55555555-5555-4555-8555-555555555555",
    at: "2026-11-18T10:00:00.000Z",
    ...(type === "comment.created" ? { taskId: t1.id } : {}),
  });
}

function failure(status: number, code: ProblemCode) {
  return new ApiFailure({ status, code });
}

/** A module over a fake port, attached as the hook attaches it. */
function setup() {
  const fake = fakeBoardPort();
  const announce = vi.fn<(message: string) => void>();
  const onArchived = vi.fn<() => void>();
  const sync = createBoardSync({ port: fake.port, announce, onArchived });
  sync.attach();
  const board = () => sync.getSnapshot().board;
  return { fake, sync, announce, onArchived, board };
}

/**
 * Answers the pending load: the columns, the tasks of the columns that are not Done, then
 * each Done column's window, whole unless `earlier` gives its cursor (WS-200).
 */
async function answerLoad(
  fake: FakeBoardPort,
  tasks: TaskSummary[] = [t1, t2, t3],
  columns: Column[] = [todo, doing, done],
  earlier: Readonly<Record<string, string>> = {},
) {
  const doneIds = new Set(columns.filter((item) => item.category === "done").map((c) => c.id));
  await fake.answer("columns", columns);
  await fake.answer(
    "openTasks",
    tasks.filter((item) => !doneIds.has(item.columnId ?? "")),
  );
  for (const columnId of doneIds) {
    await fake.answer(["columnWindow", columnId], {
      tasks: tasks.filter((item) => item.columnId === columnId),
      earlier: earlier[columnId] ?? null,
    });
  }
}

/** Fails the pending load: the columns answer, every task fails. */
async function failLoad(fake: FakeBoardPort) {
  await fake.answer("columns", [todo, doing, done]);
  await fake.fail("openTasks", failure(500, "internal_error"));
  // The Done column's window was asked for with the columns; it answers too late to count.
  await fake.answer(["columnWindow", done.id], { tasks: [], earlier: null });
}

/** The first load's calls (WS-200): the columns, the open tasks, then each Done window. */
const LOAD_CALLS = ["columns", "openTasks", `columnWindow ${done.id}`];

/** A module whose stream opened and whose first load landed. */
async function ready(tasks?: TaskSummary[]) {
  const mounted = setup();
  mounted.sync.opened();
  await answerLoad(mounted.fake, tasks);
  return mounted;
}

/** The task and column reads made, in order. */
function reads(fake: FakeBoardPort): string[] {
  return fake.calls().filter((call) => call.startsWith("task ") || call.startsWith("columnTasks"));
}

describe("boardSync: loading", () => {
  it("loads columns and tasks and groups them by column in board order", async () => {
    const { sync, board } = await ready();

    expect(sync.getSnapshot().columns.map((item) => item.name)).toEqual([
      "To do",
      "In progress",
      "Done",
    ]);
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);
    expect(keys(board(), doing.id)).toEqual(["OPA-3"]);
    expect(keys(board(), done.id)).toEqual([]);
  });

  it("reports an error, and loads again on reload", async () => {
    const { fake, sync, board } = setup();
    sync.opened();
    await failLoad(fake);
    expect(sync.getSnapshot().phase).toBe("error");

    const reloaded = sync.reload();
    await answerLoad(fake, [t1]);
    await reloaded;

    expect(sync.getSnapshot().phase).toBe("ready");
    expect(keys(board(), todo.id)).toEqual(["OPA-1"]);
  });
});

describe("boardSync: adding", () => {
  it("appends an added task at the end of its column", async () => {
    const { sync, board } = await ready();

    sync.added(full(task(4, todo.id)));

    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2", "OPA-4"]);
  });
});

describe("boardSync: moving", () => {
  it("places the card at once, sends the move, and takes the returned version", async () => {
    const { fake, sync, board } = await ready();

    const drop = sync.drop(t2.id, doing.id, 0);

    expect(keys(board(), doing.id)).toEqual(["OPA-2", "OPA-3"]);
    expect(sync.getSnapshot().moving).toBe(true);
    expect(fake.argsOf("move")).toEqual([
      t2.id,
      { columnId: doing.id, beforeTaskId: t3.id, version: 4 },
    ]);

    await fake.answer(["move", t2.id], full(t2, { columnId: doing.id, version: 5 }));
    await drop;

    expect(sync.getSnapshot().moving).toBe(false);
    expect(board()[doing.id]?.[0]).toMatchObject({ key: "OPA-2", version: 5 });
    expect(board()[doing.id]?.[0]).not.toHaveProperty("description");
  });

  it("places its own move within a column without reading the column (WS-113)", async () => {
    const { fake, sync, board } = await ready();

    const drop = sync.drop(t1.id, todo.id, 1);
    await fake.answer(["move", t1.id], full(t1, { version: 2 }));
    await drop;

    expect(keys(board(), todo.id)).toEqual(["OPA-2", "OPA-1"]);
    expect(board()[todo.id]?.[1]).toMatchObject({ version: 2 });
    expect(reads(fake)).toEqual([]);
  });

  it("sends nothing when the card is dropped on its own place", async () => {
    const { fake, sync } = await ready();

    await sync.drop(t2.id, todo.id, 1);

    expect(fake.count("move")).toBe(0);
  });

  it.each([
    [failure(409, "version_conflict"), "Someone else changed OPA-2. The board was refreshed."],
    [failure(409, "project_archived"), "The project is archived."],
    [failure(404, "not_found"), "OPA-2 no longer exists. The board was refreshed."],
    [failure(500, "internal_error"), "Could not move OPA-2. The board was refreshed."],
  ])("reloads the whole board after a failed move and explains it", async (answer, message) => {
    const { fake, sync, announce, board } = await ready();
    expect(fake.count("columns")).toBe(1);

    const drop = sync.drop(t2.id, done.id, 0);
    await fake.fail(["move", t2.id], answer);
    expect(announce).not.toHaveBeenCalled();
    await answerLoad(fake);
    await drop;

    expect(fake.count("columns")).toBe(2);
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);
    expect(keys(board(), done.id)).toEqual([]);
    expect(announce).toHaveBeenCalledWith(message);
    expect(sync.getSnapshot().moving).toBe(false);
  });

  it.each([
    [failure(409, "version_conflict"), "Outra pessoa alterou OPA-2. O quadro foi atualizado."],
    [failure(409, "project_archived"), "O projeto está arquivado."],
    [failure(404, "not_found"), "OPA-2 já não existe. O quadro foi atualizado."],
    [failure(500, "internal_error"), "Não foi possível mover OPA-2. O quadro foi atualizado."],
  ])("explains a failed move in the page's language (WS-182)", async (answer, message) => {
    const { fake, sync, announce, onArchived } = await ready();
    sync.setPage({ announce, onArchived, t: translatorFor("pt-PT") });

    const drop = sync.drop(t2.id, done.id, 0);
    await fake.fail(["move", t2.id], answer);
    await answerLoad(fake);
    await drop;

    expect(announce).toHaveBeenCalledWith(message);
  });

  it("reloads after a network failure too", async () => {
    const { fake, sync, announce } = await ready();

    const drop = sync.drop(t2.id, done.id, 0);
    await fake.fail(["move", t2.id], new TypeError("offline"));
    await answerLoad(fake);
    await drop;

    expect(fake.count("columns")).toBe(2);
    expect(announce).toHaveBeenCalledWith("Could not move OPA-2. The board was refreshed.");
  });

  it("tells the page when the project turned out to be archived", async () => {
    const { fake, sync, onArchived } = await ready();

    const drop = sync.drop(t2.id, done.id, 0);
    await fake.fail(["move", t2.id], failure(409, "project_archived"));
    await answerLoad(fake);
    await drop;

    expect(onArchived).toHaveBeenCalledOnce();
  });
});

describe("boardSync: changes made in the task detail (WS-038 section 4)", () => {
  it("replaces a changed task in place", async () => {
    const { sync, board } = await ready();

    sync.taskChanged(full({ ...t2, title: "Renamed", version: 5 }));

    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);
    expect(board()[todo.id]?.[1]).toMatchObject({ title: "Renamed", version: 5 });
    expect(board()[todo.id]?.[1]).not.toHaveProperty("description");
  });

  // Renamed from "... to the end of that column" (WT-18 decision 5, user story 3).
  it("moves a task that changed column to its place in that column", async () => {
    const { fake, sync, board } = await ready();
    const moved = { ...t1, columnId: doing.id, version: 2 };

    sync.taskChanged(full(moved));
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);
    await fake.answer(["columnTasks", doing.id], [moved, t3]);

    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
    expect(keys(board(), doing.id)).toEqual(["OPA-1", "OPA-3"]);
  });

  it("removes a deleted task", async () => {
    const { sync, board } = await ready();

    sync.taskDeleted(t1.id);

    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
  });

  it("removes a task moved to the backlog (WS-101)", async () => {
    const { sync, board } = await ready();

    sync.taskChanged(full({ ...t1, columnId: null, version: 2 }));

    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
    expect(consistent(board())).toBe(true);
  });

  it("ignores a task-page change for a task it does not show", async () => {
    const { fake, sync, board } = await ready();
    const before = board();

    sync.taskChanged(full(task(9, todo.id)));
    await settle();

    expect(board()).toBe(before);
    expect(reads(fake)).toEqual([]);
  });

  it("a task-page change during a drag waits until the drag ends", async () => {
    const { sync, board } = await ready();
    sync.hold(true);

    sync.taskChanged(full({ ...t2, title: "Renamed", version: 5 }));
    expect(board()[todo.id]?.[1]).toMatchObject({ title: t2.title, version: 4 });

    sync.hold(false);
    expect(board()[todo.id]?.[1]).toMatchObject({ title: "Renamed", version: 5 });
  });

  it("a task-page change while a move is saved waits until it ends", async () => {
    const { fake, sync, board } = await ready();
    const drop = sync.drop(t1.id, doing.id, 0);

    sync.taskChanged(full({ ...t2, title: "Renamed", version: 5 }));
    expect(board()[todo.id]?.[0]).toMatchObject({ title: t2.title, version: 4 });

    await fake.answer(["move", t1.id], full(t1, { columnId: doing.id, version: 2 }));
    await drop;
    expect(board()[todo.id]?.[0]).toMatchObject({ title: "Renamed", version: 5 });
  });

  it("a task-page delete during a drag waits until it ends", async () => {
    const { sync, board } = await ready();
    sync.hold(true);

    sync.taskDeleted(t1.id);
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);

    sync.hold(false);
    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
  });

  it("a task-page change during a load waits for it, then meets the version rule", async () => {
    const { fake, sync, board } = await ready();
    sync.event(event("column.changed", doing.id, 2));

    sync.taskChanged(full({ ...t2, title: "Renamed", version: 5 }));
    expect(board()[todo.id]?.[1]).toMatchObject({ version: 4 });
    await answerLoad(fake, [t1, { ...t2, title: "Newer", version: 6 }, t3]);

    expect(board()[todo.id]?.[1]).toMatchObject({ title: "Newer", version: 6 });
    expect(reads(fake)).toEqual([]);
  });
});

describe("boardSync: other people's changes (WS-048 section 4)", () => {
  it("ignores the echo of a version it already holds", async () => {
    const { fake, sync } = await ready();

    sync.event(event("task.moved", t2.id, 4));
    sync.event(event("task.updated", t2.id, 3));

    expect(reads(fake)).toEqual([]);
  });

  it("replaces an updated card in place when it stays in its column", async () => {
    const { fake, sync, board } = await ready();

    sync.event(event("task.updated", t2.id, 5));
    await fake.answer(["task", t2.id], full({ ...t2, title: "Renamed", version: 5 }));

    expect(board()[todo.id]?.[1]).toMatchObject({ title: "Renamed", version: 5 });
    expect(board()[todo.id]?.[1]).not.toHaveProperty("description");
    expect(reads(fake)).toEqual([`task ${t2.id}`]);
  });

  it("moves a card by reloading its new column, and takes it out of the old one", async () => {
    const { fake, sync, board } = await ready();
    const moved = { ...t1, columnId: doing.id, version: 2 };

    sync.event(event("task.moved", t1.id, 2));
    await fake.answer(["task", t1.id], full(moved));
    await fake.answer(["columnTasks", doing.id], [moved, t3]);

    expect(keys(board(), doing.id)).toEqual(["OPA-1", "OPA-3"]);
    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
  });

  it("reorders a card moved within its column by reading that column (WS-113)", async () => {
    const { fake, sync, board } = await ready();
    const moved = { ...t1, version: 2 };

    sync.event(event("task.moved", t1.id, 2));
    await fake.answer(["task", t1.id], full(moved));
    await fake.answer(["columnTasks", todo.id], [t2, moved]);

    expect(keys(board(), todo.id)).toEqual(["OPA-2", "OPA-1"]);
    expect(reads(fake)).toEqual([`task ${t1.id}`, `columnTasks ${todo.id}`]);
  });

  it("still reads the column when an update follows a move during the task's fetch (WS-113)", async () => {
    const { fake, sync, board } = await ready();

    sync.event(event("task.updated", t1.id, 2));
    sync.event(event("task.moved", t1.id, 3));
    sync.event(event("task.updated", t1.id, 4));
    const latest = { ...t1, title: "Renamed", version: 4 };
    await fake.answer(["task", t1.id], full({ ...t1, version: 2 }));
    await fake.answer(["task", t1.id], full(latest));
    await fake.answer(["columnTasks", todo.id], [t2, latest]);

    expect(keys(board(), todo.id)).toEqual(["OPA-2", "OPA-1"]);
    expect(board()[todo.id]?.[1]).toMatchObject({ title: "Renamed", version: 4 });
  });

  it("removes a card whose task moved to the backlog, reading no column (WS-101)", async () => {
    const { fake, sync, board } = await ready();

    sync.event(event("task.moved", t1.id, 2));
    await fake.answer(["task", t1.id], full({ ...t1, columnId: null, version: 2 }));

    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
    expect(consistent(board())).toBe(true);
    expect(fake.count("columnTasks")).toBe(0);
  });

  it("shows a created or restored task in its place in its column", async () => {
    const { fake, sync, board } = await ready();
    const created = task(4, todo.id);

    sync.event(event("task.created", created.id, 1));
    await fake.answer(["task", created.id], full(created));
    await fake.answer(["columnTasks", todo.id], [t1, created, t2]);

    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-4", "OPA-2"]);

    const restored = task(5, doing.id, { version: 3 });
    sync.event(event("task.restored", restored.id, 3));
    await fake.answer(["task", restored.id], full(restored));
    await fake.answer(["columnTasks", doing.id], [t3, restored]);

    expect(keys(board(), doing.id)).toEqual(["OPA-3", "OPA-5"]);
  });

  it("removes a deleted card without asking the server", async () => {
    const { fake, sync, board } = await ready();

    sync.event(event("task.deleted", t1.id, 2));

    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
    expect(reads(fake)).toEqual([]);
  });

  it("removes a card whose task turns out deleted or gone", async () => {
    const { fake, sync, board } = await ready();

    sync.event(event("task.updated", t1.id, 2));
    sync.event(event("task.updated", t2.id, 5));
    await fake.answer(
      ["task", t1.id],
      full({ ...t1, version: 2, deletedAt: "2026-11-18T10:00:00.000Z" }),
    );
    await fake.fail(["task", t2.id], failure(404, "not_found"));

    expect(keys(board(), todo.id)).toEqual([]);
  });

  it("reloads the whole board when a column changes", async () => {
    const { fake, sync } = await ready();

    sync.event(event("column.changed", doing.id, 2));

    expect(fake.count("columns")).toBe(2);
  });

  it("leaves a project change to the frame (WS-049 section 2)", async () => {
    const { fake, sync } = await ready();

    sync.event(event("project.changed", PROJECT_ID, 3));
    await settle();

    expect(fake.calls()).toEqual(LOAD_CALLS);
  });

  it("does nothing for comments and epics, which a card does not show", async () => {
    const { fake, sync } = await ready();

    sync.event(event("comment.created", "99999999-9999-4999-8999-999999999999", null));
    sync.event(event("epic.changed", "99999999-9999-4999-8999-999999999999", 2));
    await settle();

    expect(fake.calls()).toEqual(LOAD_CALLS);
  });

  describe("label.changed (WS-108)", () => {
    const labelled = task(1, todo.id, { labels: [ref(bugLabel), ref(uiLabel)] });
    const alsoBug = task(2, todo.id, { labels: [ref(bugLabel)] });

    function labelsOf(board: Board) {
      return (board[todo.id] ?? []).map((item) => item.labels);
    }

    it("reads the labels once and rewrites the cards, without loading the tasks again", async () => {
      const { fake, sync, board } = await ready([labelled, alsoBug, t3]);

      sync.event(event("label.changed", uiLabel.id, null));
      // UI was deleted; Bug was renamed and recoloured.
      await fake.answer("labels", [{ ...bugLabel, name: "Defect", colour: "pink", version: 2 }]);

      const defect = { id: bugLabel.id, name: "Defect", colour: "pink" };
      expect(labelsOf(board())).toEqual([[defect], [defect]]);
      expect(fake.count("labels")).toBe(1);
      expect(fake.count("columns")).toBe(1);
      expect(fake.count("openTasks")).toBe(1);
    });

    it("waits while a drag is in progress", async () => {
      const { fake, sync, board } = await ready([labelled, t3]);
      sync.hold(true);

      sync.event(event("label.changed", uiLabel.id, null));
      expect(fake.count("labels")).toBe(0);
      sync.hold(false);
      await fake.answer("labels", [bugLabel]);

      expect(labelsOf(board())).toEqual([[ref(bugLabel)]]);
    });
  });
});

describe("boardSync: events during a drag or a move (WS-048 section 5)", () => {
  it("holds events while a drag is in progress, and applies them once it ends", async () => {
    const { sync, board } = await ready();

    sync.hold(true);
    sync.event(event("task.deleted", t1.id, 2));
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);

    sync.hold(false);

    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
  });

  it("holds events while a move is being saved", async () => {
    const { fake, sync, board } = await ready();
    const drop = sync.drop(t2.id, doing.id, 0);

    sync.event(event("task.deleted", t1.id, 2));
    expect(keys(board(), todo.id)).toEqual(["OPA-1"]);

    await fake.answer(["move", t2.id], full(t2, { columnId: doing.id, version: 5 }));
    await drop;

    expect(keys(board(), todo.id)).toEqual([]);
    expect(keys(board(), doing.id)).toEqual(["OPA-2", "OPA-3"]);
  });

  it("reloads once instead of applying more than 200 held events", async () => {
    const { fake, sync } = await ready();
    sync.hold(true);
    for (let i = 0; i < 201; i++) sync.event(event("task.deleted", t1.id, 2));

    sync.hold(false);

    expect(fake.count("columns")).toBe(2);
  });
});

const t2Moved = { ...t2, columnId: doing.id, version: 5 };

describe("boardSync: loads around drags and moves (WS-082)", () => {
  const triggers = {
    reconnect: async () => {
      const mounted = await ready();
      return {
        ...mounted,
        trigger: () => {
          mounted.sync.reconnected();
        },
      };
    },
    "first open after the fallback load": async () => {
      const mounted = setup();
      mounted.sync.fallback();
      await answerLoad(mounted.fake);
      return {
        ...mounted,
        trigger: () => {
          mounted.sync.opened();
        },
      };
    },
  };

  it.each(Object.keys(triggers) as (keyof typeof triggers)[])(
    "a %s during a move loads nothing until the move ends, then loads once (test 1)",
    async (name) => {
      const { fake, sync, board, trigger } = await triggers[name]();
      const drop = sync.drop(t2.id, doing.id, 0);

      trigger();
      await settle();
      expect(fake.count("columns")).toBe(1);

      await fake.answer(["move", t2.id], full(t2Moved));
      await drop;
      expect(fake.count("columns")).toBe(2);
      await answerLoad(fake, [t1, t2Moved, t3]);

      expect(fake.count("columns")).toBe(2);
      expect(keys(board(), doing.id)).toEqual(["OPA-2", "OPA-3"]);
      expect(consistent(board())).toBe(true);
    },
  );

  it.each(Object.keys(triggers) as (keyof typeof triggers)[])(
    "a %s answered with the board before the move never leaves a card in the wrong column (test 2)",
    async (name) => {
      const { fake, sync, board, trigger } = await triggers[name]();
      const drop = sync.drop(t2.id, doing.id, 0);

      trigger();
      await settle();
      await fake.answer(["move", t2.id], full(t2Moved));
      await drop;
      await answerLoad(fake, [t1, t2Moved, t3]);

      expect(consistent(board())).toBe(true);
      expect(keys(board(), doing.id)).toEqual(["OPA-2", "OPA-3"]);
    },
  );

  it("drops a load that was in flight when a drag started, and loads once after it (test 3)", async () => {
    const { fake, sync, board } = await ready();

    sync.event(event("column.changed", doing.id, 2));
    sync.hold(true);
    await answerLoad(fake, [t1]);

    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);
    expect(fake.count("columns")).toBe(2);

    sync.hold(false);
    await answerLoad(fake, [t1, t2]);

    expect(keys(board(), doing.id)).toEqual([]);
    expect(fake.count("columns")).toBe(3);
  });

  it("runs one load at a time: a burst during a load costs one more (test 4)", async () => {
    const { fake, sync, board } = await ready();

    sync.event(event("column.changed", doing.id, 2));
    sync.event(event("column.changed", doing.id, 3));
    sync.event(event("column.changed", doing.id, 4));
    expect(fake.count("columns")).toBe(2);

    await answerLoad(fake, [t1, t2, t3]);
    await answerLoad(fake, [t1, t2]);

    expect(fake.count("columns")).toBe(3);
    expect(keys(board(), doing.id)).toEqual([]);
  });

  it("applies only the last load, whichever lands last (test 5)", async () => {
    const { fake, sync, board } = setup();
    sync.fallback();
    expect(fake.count("columns")).toBe(1);

    sync.opened();
    await settle();
    await answerLoad(fake, [t1, t2, t3]);
    await answerLoad(fake, [t1, t2]);

    expect(sync.getSnapshot().phase).toBe("ready");
    expect(keys(board(), doing.id)).toEqual([]);
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);
  });

  it("does not report the error of a load that a newer one replaces (test 6)", async () => {
    const { fake, sync, board } = setup();
    sync.opened();
    expect(fake.count("columns")).toBe(1);

    sync.event(event("column.changed", doing.id, 2));
    await failLoad(fake);
    await answerLoad(fake);

    expect(sync.getSnapshot().phase).toBe("ready");
    expect(keys(board(), doing.id)).toEqual(["OPA-3"]);
  });
});

describe("boardSync: events during a load (WS-082)", () => {
  // A task.updated with the version held is read once for its progress only (WS-135
  // section 5): the card keeps every other field of the snapshot.
  it.each([
    ["holds the version", { ...t1, version: 2 }],
    ["is older", t1],
  ])(
    "holds an event until the load lands, then applies the version rule: the snapshot %s (test 7)",
    async (_, inSnapshot) => {
      const { fake, sync, board } = await ready();

      sync.event(event("column.changed", doing.id, 2));
      sync.event(event("task.updated", t1.id, 2));
      expect(reads(fake)).toEqual([]);

      await answerLoad(fake, [inSnapshot, t2, t3]);
      expect(reads(fake)).toEqual([`task ${t1.id}`]);
      await fake.answer(["task", t1.id], full({ ...t1, title: "Renamed", version: 2 }));

      expect(reads(fake)).toEqual([`task ${t1.id}`]);
      expect(board()[todo.id]?.[0]).toMatchObject({ version: 2 });
    },
  );

  it("does not lose an event that arrives during the first load (test 8)", async () => {
    const created = task(4, todo.id);
    const { fake, sync, board } = setup();
    sync.opened();
    expect(fake.count("columns")).toBe(1);

    sync.event(event("task.created", created.id, 1));
    // Anything the event starts has had every chance to finish before the snapshot lands.
    await settle();
    await answerLoad(fake, [t1, t2, t3]);
    await fake.answer(["task", created.id], full(created));
    await fake.answer(["columnTasks", todo.id], [t1, t2, created]);

    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2", "OPA-4"]);
  });
});

describe("boardSync: the board stays consistent (WS-082)", () => {
  it("puts a move's answer in the column it names, even when a refresh answers during the move (test 9)", async () => {
    const t2v5 = { ...t2, version: 5 };
    const t2v6 = { ...t2, columnId: doing.id, version: 6 };
    const { fake, sync, board } = await ready();
    sync.event(event("task.updated", t2.id, 5));

    const drop = sync.drop(t2.id, doing.id, 0);
    await fake.answer(["task", t2.id], full(t2v5));
    // Nothing changes under the move (WS-123 section 4): the card stays where it was dropped.
    expect(keys(board(), todo.id)).toEqual(["OPA-1"]);
    expect(keys(board(), doing.id)).toEqual(["OPA-2", "OPA-3"]);
    // The refresh is fetched again after the move, and the server now holds the move.
    await fake.answer(["move", t2.id], full(t2v6));
    await drop;
    await fake.answer(["task", t2.id], full(t2v6));

    expect(keys(board(), doing.id)).toEqual(["OPA-2", "OPA-3"]);
    expect(board()[doing.id]?.[0]).toMatchObject({ version: 6 });
    expect(consistent(board())).toBe(true);
  });

  it("shows a task once when its event put it on the board before the answer (test 10)", async () => {
    const created = task(4, todo.id);
    const { fake, sync, board } = await ready();
    sync.event(event("task.created", created.id, 1));
    await fake.answer(["task", created.id], full(created));
    await fake.answer(["columnTasks", todo.id], [t1, t2, created]);
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2", "OPA-4"]);

    sync.added(full(created));
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2", "OPA-4"]);

    sync.added(full({ ...created, title: "Newer", version: 2 }));
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2", "OPA-4"]);
    expect(board()[todo.id]?.[2]).toMatchObject({ title: "Newer", version: 2 });
  });

  it.each([3, 4])(
    "ignores a change from the task detail with version %i when the board holds 4 (test 11)",
    async (version) => {
      const { fake, sync, board } = await ready();
      const before = board();

      sync.taskChanged(full({ ...t2, title: "Renamed", version }));
      await settle();

      expect(board()).toBe(before);
      expect(reads(fake)).toEqual([]);
    },
  );
});

describe("boardSync: the newest state wins (WS-123)", () => {
  /** OPA-1's move within "To do" starts a column read that the test answers later. */
  async function staleColumnRead() {
    const mounted = await ready();
    const moved = { ...t1, version: 2 };
    mounted.sync.event(event("task.moved", t1.id, 2));
    await mounted.fake.answer(["task", t1.id], full(moved));
    expect(mounted.fake.pending()).toEqual([`columnTasks ${todo.id}`]);
    return { ...mounted, moved };
  }

  it("does not apply a column read that a newer change overtook (test 4)", async () => {
    const { fake, sync, board, moved } = await staleColumnRead();
    const renamed = { ...t2, title: "Renamed", version: 5 };
    sync.event(event("task.updated", t2.id, 5));
    await fake.answer(["task", t2.id], full(renamed));
    expect(board()[todo.id]?.[1]).toMatchObject({ version: 5 });

    await fake.answer(["columnTasks", todo.id], [t2, moved]);
    await fake.answer(["columnTasks", todo.id], [renamed, moved]);

    expect(keys(board(), todo.id)).toEqual(["OPA-2", "OPA-1"]);
    expect(board()[todo.id]?.[0]).toMatchObject({ title: "Renamed", version: 5 });
    expect(fake.count(["columnTasks", todo.id])).toBe(2);
  });

  it("does not bring back a card deleted before the old read returns (test 5)", async () => {
    const { fake, sync, board, moved } = await staleColumnRead();
    sync.event(event("task.deleted", t2.id, 5));
    expect(keys(board(), todo.id)).toEqual(["OPA-1"]);

    await fake.answer(["columnTasks", todo.id], [t2, moved]);
    await fake.answer(["columnTasks", todo.id], [moved]);

    expect(keys(board(), todo.id)).toEqual(["OPA-1"]);
  });

  it("does not bring back a card moved to another column before the old read returns (test 5)", async () => {
    const { fake, sync, board, moved } = await staleColumnRead();
    const t2Elsewhere = { ...t2, columnId: doing.id, version: 5 };
    sync.event(event("task.moved", t2.id, 5));
    await fake.answer(["task", t2.id], full(t2Elsewhere));
    await fake.answer(["columnTasks", doing.id], [t2Elsewhere, t3]);
    expect(keys(board(), doing.id)).toEqual(["OPA-2", "OPA-3"]);

    await fake.answer(["columnTasks", todo.id], [t2, moved]);
    await fake.answer(["columnTasks", todo.id], [moved]);

    expect(keys(board(), todo.id)).toEqual(["OPA-1"]);
    expect(keys(board(), doing.id)).toEqual(["OPA-2", "OPA-3"]);
  });

  it("applies no column read under a drag, and reads the column once it ends (test 6)", async () => {
    const { fake, sync, board, moved } = await staleColumnRead();
    sync.hold(true);

    await fake.answer(["columnTasks", todo.id], [t2, moved]);
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);

    sync.hold(false);
    await fake.answer(["columnTasks", todo.id], [t2, moved]);

    expect(keys(board(), todo.id)).toEqual(["OPA-2", "OPA-1"]);
    expect(fake.count(["columnTasks", todo.id])).toBe(2);
  });

  it("applies no card fetched under a drag, and fetches it again once it ends (test 7)", async () => {
    const { fake, sync, board } = await ready();
    sync.event(event("task.updated", t2.id, 5));
    sync.hold(true);

    const renamed = { ...t2, title: "Renamed", version: 5 };
    await fake.answer(["task", t2.id], full(renamed));
    expect(board()[todo.id]?.[1]).toMatchObject({ title: t2.title, version: 4 });

    sync.hold(false);
    await fake.answer(["task", t2.id], full(renamed));

    expect(board()[todo.id]?.[1]).toMatchObject({ title: "Renamed", version: 5 });
    expect(fake.count(["task", t2.id])).toBe(2);
  });
});

describe("boardSync: a parent's progress (WS-135 test 7)", () => {
  it("takes a parent's progress from a task.updated with the version it holds", async () => {
    const { fake, sync, board } = await ready();

    sync.event(event("task.updated", t1.id, t1.version));
    await fake.answer(["task", t1.id], full({ ...t1, subtasks: { done: 1, total: 2 } }));

    expect(board()[todo.id]?.[0]?.subtasks).toEqual({ done: 1, total: 2 });
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);
    expect(reads(fake)).toEqual([`task ${t1.id}`]);
  });

  it("keeps the card when the read finds a newer version, and places that as before", async () => {
    const { fake, sync, board } = await ready();

    sync.event(event("task.updated", t1.id, t1.version));
    await fake.answer(
      ["task", t1.id],
      full({ ...t1, title: "Renamed", version: 2, subtasks: { done: 0, total: 1 } }),
    );

    expect(board()[todo.id]?.[0]).toMatchObject({
      title: "Renamed",
      version: 2,
      subtasks: { done: 0, total: 1 },
    });
  });
});

describe("boardSync: orderings untested before WT-18 (decision 7)", () => {
  it("takes a progress read that returns during a hold after it", async () => {
    const { fake, sync, board } = await ready();
    const withProgress = full({ ...t1, subtasks: { done: 1, total: 2 } });
    sync.event(event("task.updated", t1.id, t1.version));
    sync.hold(true);

    await fake.answer(["task", t1.id], withProgress);
    expect(board()[todo.id]?.[0]?.subtasks).toBeNull();

    sync.hold(false);
    await fake.answer(["task", t1.id], withProgress);

    expect(board()[todo.id]?.[0]?.subtasks).toEqual({ done: 1, total: 2 });
  });

  it("reloads the board when a column read fails during the flush", async () => {
    const { fake, sync, moved } = await (async () => {
      const mounted = await ready();
      const movedT1 = { ...t1, version: 2 };
      mounted.sync.event(event("task.moved", t1.id, 2));
      await mounted.fake.answer(["task", t1.id], full(movedT1));
      return { ...mounted, moved: movedT1 };
    })();
    sync.hold(true);
    await fake.answer(["columnTasks", todo.id], [t2, moved]);

    sync.hold(false);
    expect(fake.count("columns")).toBe(1);
    await fake.fail(["columnTasks", todo.id], failure(500, "internal_error"));

    expect(fake.count("columns")).toBe(2);
  });

  it("reloads once the move ends when placing its task fails after a successful move", async () => {
    const { fake, sync, board } = await ready();
    const elsewhere = { ...t2, columnId: done.id, version: 5 };
    const drop = sync.drop(t2.id, doing.id, 0);

    await fake.answer(["move", t2.id], full(elsewhere));
    expect(fake.count("columns")).toBe(1);
    // A Done column is read by its window (WS-200).
    await fake.fail(["columnWindow", done.id], failure(500, "internal_error"));
    await drop;

    expect(sync.getSnapshot().moving).toBe(false);
    expect(fake.count("columns")).toBe(2);
    await answerLoad(fake, [t1, elsewhere, t3]);
    expect(keys(board(), done.id)).toEqual(["OPA-2"]);
    expect(consistent(board())).toBe(true);
  });

  it("reloads the board instead of applying a queue that holds a column change", async () => {
    const { fake, sync, board } = await ready();
    sync.hold(true);
    sync.event(event("task.deleted", t1.id, 2));
    sync.event(event("column.changed", doing.id, 2));

    sync.hold(false);

    expect(fake.count("columns")).toBe(2);
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);
    await answerLoad(fake, [t2, t3]);
    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
  });

  it("changes nothing and asks nothing more once detached during a load", async () => {
    const { fake, sync } = setup();
    sync.opened();
    const listener = vi.fn();
    sync.subscribe(listener);
    const before = sync.getSnapshot();

    sync.detach();
    await answerLoad(fake);

    expect(sync.getSnapshot().board).toBe(before.board);
    expect(listener).not.toHaveBeenCalled();
    expect(fake.calls()).toEqual(LOAD_CALLS);
  });

  it("changes nothing and asks nothing more once detached during a move", async () => {
    const { fake, sync, announce } = await ready();
    const drop = sync.drop(t2.id, doing.id, 0);
    const listener = vi.fn();
    sync.subscribe(listener);

    sync.detach();
    await fake.fail(["move", t2.id], failure(500, "internal_error"));
    await drop;

    expect(listener).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
    expect(fake.calls()).toEqual([...LOAD_CALLS, `move ${t2.id}`]);
  });

  it("reads a task again when its read returns during a hold with another event queued", async () => {
    const { fake, sync, board } = await ready();
    sync.event(event("task.updated", t2.id, 5));
    sync.hold(true);
    sync.event(event("task.updated", t2.id, 6));

    await fake.answer(["task", t2.id], full({ ...t2, title: "Five", version: 5 }));
    expect(board()[todo.id]?.[1]).toMatchObject({ version: 4 });

    sync.hold(false);
    const six = full({ ...t2, title: "Six", version: 6 });
    while (fake.pending().includes(`task ${t2.id}`)) await fake.answer(["task", t2.id], six);

    expect(board()[todo.id]?.[1]).toMatchObject({ title: "Six", version: 6 });
    expect(fake.count(["task", t2.id])).toBeGreaterThanOrEqual(2);
    expect(fake.pending()).toEqual([]);
  });
});

describe("boardSync: a gone view starts nothing (WS-243)", () => {
  it("starts no load when a placement read fails after the view is detached (test 3)", async () => {
    const { fake, sync } = await ready();
    const moved = { ...t1, columnId: doing.id, version: 2 };
    sync.taskChanged(full(moved));
    expect(fake.pending()).toEqual([`columnTasks ${doing.id}`]);

    sync.detach();
    await fake.fail(["columnTasks", doing.id], failure(500, "internal_error"));
    await settle();

    expect(fake.count("columns")).toBe(1);
    expect(fake.pending()).toEqual([]);
  });

  it("starts no load when a flushed stale column read fails after the view is detached (test 4)", async () => {
    const { fake, sync } = await ready();
    const moved = { ...t1, version: 2 };
    sync.event(event("task.moved", t1.id, 2));
    await fake.answer(["task", t1.id], full(moved));
    sync.hold(true);
    await fake.answer(["columnTasks", todo.id], [t2, moved]);
    sync.hold(false);
    expect(fake.pending()).toEqual([`columnTasks ${todo.id}`]);

    sync.detach();
    await fake.fail(["columnTasks", todo.id], failure(500, "internal_error"));
    await settle();

    expect(fake.count("columns")).toBe(1);
    expect(fake.pending()).toEqual([]);
  });
});

describe("boardSync: its snapshots", () => {
  it("publishes a new snapshot for a change and the same one otherwise", async () => {
    const { sync } = await ready();
    const listener = vi.fn();
    sync.subscribe(listener);
    const first = sync.getSnapshot();
    expect(sync.getSnapshot()).toBe(first);

    sync.event(event("task.deleted", t1.id, 2));
    expect(listener).toHaveBeenCalledOnce();
    const second = sync.getSnapshot();
    expect(second).not.toBe(first);

    sync.event(event("task.updated", t2.id, 4));
    await settle();
    expect(sync.getSnapshot()).toBe(second);
    expect(listener).toHaveBeenCalledOnce();
  });
});

describe("boardSync: a Done column shows its recent tasks (WS-200)", () => {
  // Numbered past t1 to t3, so no Done task shares their ids.
  const d = (n: number) => task(100 + n, done.id);
  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => d(from + index));

  /** A board whose Done column shows its last 50 tasks of 100, with earlier ones to load. */
  async function recent() {
    const mounted = setup();
    mounted.sync.opened();
    await answerLoad(mounted.fake, [t1, t2, t3, ...range(51, 100)], undefined, {
      [done.id]: "before-51",
    });
    return mounted;
  }

  it("loads the open columns whole and each Done column's last 50 (test 4)", async () => {
    const { fake, sync, board } = await recent();

    expect(fake.calls()).toEqual(LOAD_CALLS);
    expect(fake.argsOf(["columnWindow", done.id])).toEqual([done.id, 50]);
    expect(keys(board(), todo.id)).toEqual(["OPA-1", "OPA-2"]);
    expect(keys(board(), done.id)).toHaveLength(50);
    expect(keys(board(), done.id)[0]).toBe(d(51).key);
    expect(sync.getSnapshot().earlier).toEqual({ [done.id]: "before-51" });
  });

  it("shows the 50 before above the cards shown, until none are left (test 5)", async () => {
    const { fake, sync, board } = await recent();

    const shown = sync.showEarlier(done.id);
    expect(fake.argsOf(["columnWindow", done.id])).toEqual([done.id, 50, "before-51"]);
    await fake.answer(["columnWindow", done.id], { tasks: range(1, 50), earlier: null });
    await shown;

    expect(keys(board(), done.id)).toEqual(range(1, 100).map((item) => item.key));
    expect(sync.getSnapshot().earlier).toEqual({});
  });

  it("shows a task moved into Done at its end, hiding none shown (test 6)", async () => {
    const { fake, sync, board } = await recent();
    const moved = { ...t1, columnId: done.id, version: 2 };

    sync.event(event("task.moved", t1.id, 2));
    await fake.answer(["task", t1.id], full(moved));
    expect(fake.argsOf(["columnWindow", done.id])).toEqual([done.id, 51]);
    await fake.answer(["columnWindow", done.id], {
      tasks: [...range(51, 100), moved],
      earlier: "before-51",
    });

    expect(keys(board(), done.id)).toEqual([...range(51, 100), moved].map((item) => item.key));
    expect(keys(board(), todo.id)).toEqual(["OPA-2"]);
    expect(consistent(board())).toBe(true);
  });

  it("changes nothing for a change to a Done task it does not show (test 6)", async () => {
    const { fake, sync, board } = await recent();
    const before = board();

    sync.event(event("task.updated", d(10).id, 2));
    await fake.answer(["task", d(10).id], full({ ...d(10), title: "Renamed", version: 2 }));

    expect(board()).toBe(before);
    expect(fake.count("columnWindow")).toBe(1);
  });

  it("changes nothing when a task moved among the earlier Done tasks (test 6)", async () => {
    const { fake, sync, board } = await recent();
    const before = board();

    sync.event(event("task.moved", d(10).id, 2));
    await fake.answer(["task", d(10).id], full({ ...d(10), version: 2 }));
    await fake.answer(["columnWindow", done.id], {
      tasks: range(50, 100),
      earlier: "before-50",
    });

    expect(keys(board(), done.id)).toEqual(keys(before, done.id));
    expect(sync.getSnapshot().earlier).toEqual({ [done.id]: "before-51" });
  });

  it("reads a Done column again with as many tasks as it shows (test 7)", async () => {
    const { fake, sync, board } = await recent();
    const first = sync.showEarlier(done.id);
    await fake.answer(["columnWindow", done.id], { tasks: range(21, 50), earlier: "before-21" });
    await first;
    const second = sync.showEarlier(done.id);
    await fake.answer(["columnWindow", done.id], { tasks: range(1, 20), earlier: null });
    await second;
    expect(keys(board(), done.id)).toHaveLength(100);

    // Someone moved a shown Done task within the column: read the 100 shown, not 50.
    const moved = { ...d(60), version: 2 };
    sync.event(event("task.moved", moved.id, 2));
    await fake.answer(["task", moved.id], full(moved));
    expect(fake.argsOf(["columnWindow", done.id])).toEqual([done.id, 100]);
    const reordered = [moved, ...range(1, 100).filter((item) => item.id !== moved.id)];
    await fake.answer(["columnWindow", done.id], { tasks: reordered, earlier: null });

    expect(keys(board(), done.id)).toEqual(reordered.map((item) => item.key));
  });

  it("sends a drag into Done above its first shown card as before that card (test 8)", async () => {
    const { fake, sync, board } = await recent();

    const drop = sync.drop(t2.id, done.id, 0);

    expect(fake.argsOf("move")).toEqual([
      t2.id,
      { columnId: done.id, beforeTaskId: d(51).id, version: 4 },
    ]);
    await fake.answer(["move", t2.id], full({ ...t2, columnId: done.id, version: 5 }));
    await drop;
    expect(keys(board(), done.id).slice(0, 2)).toEqual(["OPA-2", d(51).key]);
    expect(fake.count("columnWindow")).toBe(1);
  });

  it("goes back to the last 50 of each Done column on a full load", async () => {
    const { fake, sync, board } = await recent();
    const shown = sync.showEarlier(done.id);
    await fake.answer(["columnWindow", done.id], { tasks: range(1, 50), earlier: null });
    await shown;

    sync.event(event("column.changed", doing.id, 2));
    await answerLoad(fake, [t1, t2, t3, ...range(51, 100)], undefined, {
      [done.id]: "before-51",
    });

    expect(keys(board(), done.id)).toHaveLength(50);
    expect(sync.getSnapshot().earlier).toEqual({ [done.id]: "before-51" });
  });

  it("says what Show earlier tasks showed: more, all, or nothing", async () => {
    const { fake, sync } = await recent();

    const more = sync.showEarlier(done.id);
    await fake.answer(["columnWindow", done.id], { tasks: range(41, 50), earlier: "before-41" });
    expect(await more).toBe("more");
    const all = sync.showEarlier(done.id);
    await fake.answer(["columnWindow", done.id], { tasks: range(1, 40), earlier: null });
    expect(await all).toBe("all");
    expect(await sync.showEarlier(done.id)).toBe("none");
  });

  it("keeps the cursor and the cards when Show earlier tasks fails", async () => {
    const { fake, sync, board } = await recent();
    const before = board();

    const shown = sync.showEarlier(done.id);
    await fake.fail(["columnWindow", done.id], failure(500, "internal_error"));

    expect(await shown).toBe("none");
    expect(board()).toBe(before);
    expect(sync.getSnapshot().earlier).toEqual({ [done.id]: "before-51" });
  });

  it("drops an answer that lands during a drag, and can be asked for again", async () => {
    const { fake, sync, board } = await recent();

    const shown = sync.showEarlier(done.id);
    sync.hold(true);
    await fake.answer(["columnWindow", done.id], { tasks: range(1, 50), earlier: null });
    expect(await shown).toBe("none");
    sync.hold(false);
    await settle();
    expect(keys(board(), done.id)).toHaveLength(50);
    expect(sync.getSnapshot().earlier).toEqual({ [done.id]: "before-51" });

    // Ask again (the drag's end reloaded the board first).
    if (fake.pending().includes("columns")) {
      await answerLoad(fake, [t1, t2, t3, ...range(51, 100)], undefined, {
        [done.id]: "before-51",
      });
    }
    const again = sync.showEarlier(done.id);
    await fake.answer(["columnWindow", done.id], { tasks: range(1, 50), earlier: null });
    expect(await again).toBe("all");
    expect(keys(board(), done.id)).toHaveLength(100);
  });

  it("drops an answer that a load overtook", async () => {
    const { fake, sync, board } = await recent();

    const shown = sync.showEarlier(done.id);
    sync.event(event("column.changed", doing.id, 2));
    await fake.answer(["columnWindow", done.id], { tasks: range(1, 50), earlier: null });

    expect(await shown).toBe("none");
    await answerLoad(fake, [t1, t2, t3, ...range(51, 100)], undefined, {
      [done.id]: "before-51",
    });
    expect(keys(board(), done.id)).toHaveLength(50);
    expect(sync.getSnapshot().earlier).toEqual({ [done.id]: "before-51" });
  });
});

describe("boardSync: with sprints, a Done column loads whole (WS-200 section 7, owner on 2026-12-09)", () => {
  const d = (n: number) => task(100 + n, done.id);
  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => d(from + index));

  it("loads every task of the Done column, with no earlier tasks to show", async () => {
    const { fake, sync, board } = setup();
    sync.sprints.setEnabled(true);
    sync.opened();
    await fake.answer("columns", [todo, doing, done]);
    await fake.answer("openTasks", [t1, t2, t3]);
    await fake.answer(["columnTasks", done.id], range(1, 120));

    // The open sprints are read with the board (WS-205).
    expect(fake.calls()).toEqual(["columns", "openTasks", "openSprints", `columnTasks ${done.id}`]);
    expect(fake.count("columnWindow")).toBe(0);
    expect(keys(board(), done.id)).toHaveLength(120);
    expect(sync.getSnapshot().earlier).toEqual({});
  });

  it("reads the Done column whole when a task moves into it", async () => {
    const { fake, sync, board } = setup();
    sync.sprints.setEnabled(true);
    sync.opened();
    await fake.answer("columns", [todo, doing, done]);
    await fake.answer("openTasks", [t1, t2, t3]);
    await fake.answer(["columnTasks", done.id], range(1, 120));
    const moved = { ...t1, columnId: done.id, version: 2 };

    sync.event(event("task.moved", t1.id, 2));
    await fake.answer(["task", t1.id], full(moved));
    await fake.answer(["columnTasks", done.id], [...range(1, 120), moved]);

    expect(keys(board(), done.id)).toHaveLength(121);
    expect(fake.count("columnWindow")).toBe(0);
  });
});
