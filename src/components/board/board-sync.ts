// The board's live sync (WT-18, WS-162): its state and its own rules of doc 0002 section 9,
// on the core it shares with the backlog (WS-163), with no React. It takes commands and
// publishes snapshots; `useBoard` is its adapter.
import {
  createLiveSync,
  type LivePage,
  type LivePhase,
  type LivePort,
  type LiveSnapshot,
  type LiveSync,
  summaryOf,
} from "@/components/live-sync/live-sync";
import {
  createOpenSprints,
  NO_OPEN_SPRINTS,
  type OpenSprintsCommands,
  type OpenSprintsView,
} from "@/components/live-sync/open-sprints";
import type { Column } from "@/lib/schemas/columns";
import type { Sprint } from "@/lib/schemas/sprints";
import type { Task, TaskSummary } from "@/lib/schemas/tasks";

import {
  heldVersion,
  isNewer,
  removeTask,
  replaceColumn,
  replaceInPlace,
  uniqueTasks,
  withLabels,
  withProgress,
} from "./live";
import { applyDrop, type Board, groupByColumn, moveRequest, placeOf } from "./moves";

export { MAX_HELD } from "@/components/live-sync/live-sync";

export type BoardPhase = LivePhase;

/** How many of a Done column's last tasks the board loads first, and loads more by (WS-200). */
export const DONE_WINDOW = 50;

/** A column's last tasks in board order, and the cursor of those before them, if any. */
export interface ColumnWindow {
  readonly tasks: TaskSummary[];
  readonly earlier: string | null;
}

/** The calls the board makes to the API (WT-18 decision 3, WS-200). */
export interface BoardPort extends LivePort {
  columns(): Promise<Column[]>;
  /** Every task of the columns that are not Done. */
  openTasks(): Promise<TaskSummary[]>;
  columnTasks(columnId: string): Promise<TaskSummary[]>;
  /** A column's last `size` tasks, or the `size` before `cursor`. */
  columnWindow(columnId: string, size: number, cursor?: string): Promise<ColumnWindow>;
  /** The active and planned sprints (WS-205). */
  openSprints(): Promise<Sprint[]>;
}

/** What the board's page shows. */
export interface BoardSnapshot extends LiveSnapshot {
  readonly columns: Column[];
  readonly board: Board;
  /** The cursor of each Done column's earlier tasks, while some are not loaded (WS-200). */
  readonly earlier: Readonly<Record<string, string>>;
  /** The open sprints, a part of the board's Live sync (WS-205). */
  readonly sprints: OpenSprintsView;
}

/** What the board tells its page: why a move failed, and that the project is archived. */
export type BoardPage = LivePage;

export interface BoardSync extends LiveSync<BoardSnapshot> {
  drop: (taskId: string, columnId: string, index: number) => Promise<void>;
  added: (task: Task) => void;
  /** Loads the tasks before those a Done column shows, above them (WS-200 section 5). */
  showEarlier: (columnId: string) => Promise<EarlierShown>;
  /**
   * The open sprints. `setEnabled` says whether the project has sprints: its Done columns then
   * load whole (owner, 2026-12-09), and once the board has loaded it loads again.
   */
  sprints: OpenSprintsCommands;
}

/**
 * What "Show earlier tasks" showed: earlier tasks with more left, the last of them, or
 * nothing (its answer was dropped, or it failed).
 */
export type EarlierShown = "more" | "all" | "none";

type BoardState = Pick<BoardSnapshot, "columns" | "board" | "earlier" | "sprints">;
type BoardLoaded = Pick<BoardSnapshot, "columns" | "board" | "earlier">;

/** `earlier` with a column's cursor set, or taken out when it has none. */
function withEarlier(
  earlier: Readonly<Record<string, string>>,
  columnId: string,
  cursor: string | null,
): Readonly<Record<string, string>> {
  if ((earlier[columnId] ?? null) === cursor) return earlier;
  const others = Object.entries(earlier).filter(([id]) => id !== columnId);
  return Object.fromEntries(cursor === null ? others : [...others, [columnId, cursor]]);
}

/**
 * The board's state and its live sync (WS-037, WS-048, WS-082, WS-113, WS-123, WS-162):
 * loads the columns and every task, adds created tasks, moves cards optimistically, and
 * applies other people's changes and the task page's. After a failed move the whole board
 * is loaded again, so it never shows what the server does not hold.
 *
 * The hold, the loads, the task reads and the version rule are the shared core's; the
 * board adds its column reads, each applied only when no newer change overtook it.
 */
export function createBoardSync({ port, ...page }: { port: BoardPort } & BoardPage): BoardSync {
  // Each column's epoch, one more for every change to it, and the column reads running,
  // with the tasks that asked for each and their versions (WS-123 section 3).
  const epochs = new Map<string, number>();
  const columnReads = new Map<string, { again: boolean; triggers: Map<string, number> }>();
  // Column reads that came back during a drag or a move: read again once it ends (section 4).
  const staleColumns = new Map<string, Map<string, number>>();
  // The Done columns whose earlier tasks are being read (WS-200 section 5).
  const earlierReads = new Set<string>();
  // Whether the project has sprints: then the board shows every Done task, as the active
  // sprint bounds it (WS-200 section 7, owner on 2026-12-09).
  const sprints = { on: false };
  // The open sprints, read with the board and under its hold (WS-205).
  const openSprints = createOpenSprints({
    read: () => port.openSprints(),
    current: () => core.state().sprints,
    show: (view) => {
      core.publish({}, { sprints: view });
    },
    reloadView: () => void core.reload(),
  });

  const { core, sync, part } = createLiveSync<BoardState, BoardLoaded>({
    port,
    page,
    noun: "board",
    initial: { columns: [], board: {}, earlier: {}, sprints: NO_OPEN_SPRINTS },
    part: openSprints.reader,
    view: (live) => ({
      // The columns that are not Done whole, and each Done column's last tasks, read once
      // its columns are known (WS-200 section 4).
      fetch: async () => {
        const whole = sprints.on;
        const columnsRead = port.columns();
        const windowsRead = columnsRead.then((columns) =>
          Promise.all(
            columns
              .filter((column) => column.category === "done")
              .map(async (column) => {
                // With sprints on, a Done column is loaded whole (owner, 2026-12-09).
                const read: ColumnWindow = whole
                  ? { tasks: await port.columnTasks(column.id), earlier: null }
                  : await port.columnWindow(column.id, DONE_WINDOW);
                return [column.id, read] as const;
              }),
          ),
        );
        const [columns, open, windows] = await Promise.all([
          columnsRead,
          port.openTasks(),
          windowsRead,
        ]);
        let earlier: Readonly<Record<string, string>> = {};
        for (const [columnId, read] of windows) {
          earlier = withEarlier(earlier, columnId, read.earlier);
        }
        // A task moved into Done during the load can be listed twice (WS-123 section 5).
        const tasks = uniqueTasks([...open, ...windows.flatMap(([, read]) => read.tasks)]);
        return { columns, board: groupByColumn(columns, tasks), earlier };
      },
      loaded: ({ columns, board, earlier }) => {
        setBoard(board, { phase: "ready" }, { columns, earlier });
      },
      heldVersion: (taskId) => heldVersion(current(), taskId),
      placeTask: (task, ordered) => placeTask(task, { ordered }),
      remove: (taskId) => {
        setBoard(removeTask(current(), taskId));
      },
      withProgress: (task) => {
        setBoard(withProgress(current(), task));
      },
      withLabels: (labels) => {
        setBoard(withLabels(current(), labels));
      },
      // A task the board does not show is left to its stream event.
      shows: (task) => placeOf(current(), task.id) !== null,
      columnChanged: () => void live.reload(),
      columnChangeLoads: true,
      flushStale: (whole) => {
        const columns = [...staleColumns];
        staleColumns.clear();
        if (whole) return;
        for (const [columnId, triggers] of columns) {
          // A gone view starts no load (WS-243).
          void readColumn(columnId, triggers).catch(() => {
            if (core.isAttached()) void live.reload();
          });
        }
      },
    }),
  });

  function current(): Board {
    return core.state().board;
  }

  /** Whether the board shows a column's last tasks only, as it does every Done column. */
  function isDone(columnId: string): boolean {
    return core
      .state()
      .columns.some((column) => column.id === columnId && column.category === "done");
  }

  /**
   * What a column read brings (WS-200 section 6): a column that is not Done whole; a Done
   * column's last tasks, as many as it shows and one more for each task that asked for the
   * read and is not shown there, and never fewer than the first load.
   */
  async function readTasks(
    columnId: string,
    triggers: ReadonlyMap<string, number>,
  ): Promise<ColumnWindow & { windowed: boolean }> {
    if (!isDone(columnId) || sprints.on) {
      return { tasks: await port.columnTasks(columnId), earlier: null, windowed: false };
    }
    const shown = new Set((current()[columnId] ?? []).map((item) => item.id));
    const newcomers = [...triggers.keys()].filter((id) => !shown.has(id)).length;
    const size = Math.max(shown.size + newcomers, DONE_WINDOW);
    return { ...(await port.columnWindow(columnId, size)), windowed: true };
  }

  /** Every change to the board passes here, so each changed column's epoch moves on. */
  function setBoard(
    next: Board,
    base: Partial<LiveSnapshot> = {},
    state: Partial<BoardState> = {},
  ) {
    const before = current();
    for (const [columnId, tasks] of Object.entries(next)) {
      if (before[columnId] !== tasks) epochs.set(columnId, (epochs.get(columnId) ?? 0) + 1);
    }
    core.publish(base, { ...state, board: next });
  }

  /**
   * Reads a column again and shows it (WS-123 section 3): one read per column at a time, one
   * more if asked for meanwhile. A read that a change to the column or a load overtook is
   * read again; one that returns during a drag or a move (other than the board's own move)
   * waits for it to end. Applied, it takes the tasks that asked for it out of other columns,
   * unless the board holds a newer version of them there.
   */
  async function readColumn(columnId: string, triggers: ReadonlyMap<string, number>, own = false) {
    const running = columnReads.get(columnId);
    if (running !== undefined) {
      running.again = true;
      for (const [id, version] of triggers) running.triggers.set(id, version);
      return;
    }
    const state = { again: false, triggers: new Map(triggers) };
    columnReads.set(columnId, state);
    const askedAgainOf = () => state.again;
    try {
      for (;;) {
        state.again = false;
        const epoch = epochs.get(columnId) ?? 0;
        const generation = core.generation();
        const read = await readTasks(columnId, state.triggers);
        if (!core.isAttached()) return;
        if (!own && core.isHeld()) {
          const stale = staleColumns.get(columnId) ?? new Map<string, number>();
          for (const [id, version] of state.triggers) stale.set(id, version);
          staleColumns.set(columnId, stale);
          return;
        }
        const overtaken = epoch !== (epochs.get(columnId) ?? 0) || generation !== core.generation();
        if (overtaken || askedAgainOf()) continue;
        let next = current();
        for (const [id, version] of state.triggers) {
          const heldNow = heldVersion(next, id);
          if (heldNow !== null && heldNow <= version) next = removeTask(next, id);
        }
        // The tasks that asked are among a Done column's earlier ones, not loaded: the
        // column keeps what it shows (WS-200 section 6).
        const readIds = new Set(read.tasks.map((item) => item.id));
        if (read.earlier !== null && ![...state.triggers.keys()].some((id) => readIds.has(id))) {
          setBoard(next);
          return;
        }
        setBoard(
          replaceColumn(next, columnId, read.tasks),
          {},
          read.windowed
            ? { earlier: withEarlier(core.state().earlier, columnId, read.earlier) }
            : {},
        );
        return;
      }
    } finally {
      columnReads.delete(columnId);
    }
  }

  /**
   * Shows a task newer than the card in the column its `columnId` names: in place when it
   * is there and its order cannot have changed, otherwise taken out of wherever it is and
   * that column read again (WS-048 section 4, WS-082, WS-113). `ordered` is for another
   * person's move, which may have reordered the column; the board's own move is already in
   * its place, and `own` lets its column read land while the move is still held (WS-123
   * section 3).
   */
  async function placeTask(
    task: TaskSummary,
    { ordered = false, own = false }: { ordered?: boolean; own?: boolean } = {},
  ) {
    // A task in the backlog is not on the board (WS-101 section 7).
    const columnId = task.columnId;
    if (columnId === null) {
      setBoard(removeTask(current(), task.id));
      return;
    }
    const inPlace = ordered ? null : replaceInPlace(current(), task);
    if (inPlace !== null) {
      setBoard(inPlace);
      return;
    }
    // A change that moved nothing, to a Done task the board does not load: nothing to show
    // (WS-200 section 6).
    const unloaded = core.state().earlier[columnId] !== undefined;
    if (!ordered && unloaded && placeOf(current(), task.id) === null) return;
    await readColumn(columnId, new Map([[task.id, task.version]]), own);
  }

  /**
   * Loads the tasks before those a Done column shows and puts them above (WS-200 section 5),
   * one read per column at a time. An answer that a column read or a load overtook, or that
   * lands during a drag, a move or a load, is dropped: the column keeps its cursor, so it
   * can be asked for again. A failure changes nothing. Answers what it showed.
   */
  async function showEarlier(columnId: string): Promise<EarlierShown> {
    const cursor = core.state().earlier[columnId];
    if (cursor === undefined || earlierReads.has(columnId)) return "none";
    earlierReads.add(columnId);
    try {
      const generation = core.generation();
      const read = await port.columnWindow(columnId, DONE_WINDOW, cursor);
      const overtaken =
        generation !== core.generation() ||
        sync.getSnapshot().reloading ||
        core.state().earlier[columnId] !== cursor;
      if (!core.isAttached() || core.isHeld() || overtaken) return "none";
      const before = current();
      const tasks = read.tasks.filter((item) => placeOf(before, item.id) === null);
      setBoard(
        { ...before, [columnId]: [...tasks, ...(before[columnId] ?? [])] },
        {},
        { earlier: withEarlier(core.state().earlier, columnId, read.earlier) },
      );
      return read.earlier === null ? "all" : "more";
    } catch {
      // The button stays, to try again.
      return "none";
    } finally {
      earlierReads.delete(columnId);
    }
  }

  /**
   * Shows a task the API created at the end of its column. Its event may have put it on
   * the board first: then it is replaced only by a newer version (WS-082).
   */
  function added(task: Task) {
    const before = current();
    const summary = summaryOf(task);
    if (placeOf(before, task.id) !== null) {
      if (!isNewer(heldVersion(before, task.id), task.version)) return;
      const inPlace = replaceInPlace(before, summary);
      if (inPlace !== null) setBoard(inPlace);
      return;
    }
    // A task created in the backlog does not go on the board (WS-101 section 7).
    const columnId = task.columnId;
    if (columnId === null) return;
    setBoard({ ...before, [columnId]: [...(before[columnId] ?? []), summary] });
  }

  /** Moves a card to `index` of a column: shown at once, then saved. */
  async function drop(taskId: string, columnId: string, index: number) {
    const before = current();
    const after = applyDrop(before, taskId, columnId, index);
    const request = moveRequest(before, after, taskId);
    const from = placeOf(before, taskId);
    const key = from === null ? "" : (before[from.columnId]?.[from.index]?.key ?? "");
    if (request === null) return;
    await core.move(taskId, request, {
      key,
      start: () => {
        setBoard(after, { moving: true });
      },
      // In its own column, whatever the board did meanwhile (WS-082).
      moved: async (moved) => {
        if (isNewer(heldVersion(current(), moved.id), moved.version)) {
          await placeTask(moved, { own: true });
        }
      },
    });
  }

  /**
   * Says whether the project has sprints. A change once the board has loaded loads it again,
   * as a start or a completion does (WS-144 section 9); before, the first load follows it.
   */
  function setEnabled(on: boolean) {
    sprints.on = on;
    if (part.setEnabled(on) && core.started()) void core.reload();
  }

  return {
    ...sync,
    drop,
    added,
    showEarlier,
    sprints: { ...openSprints.commands(part), setEnabled },
  };
}
