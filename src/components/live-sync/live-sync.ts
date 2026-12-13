// The live-sync core both views share (WT-18 decision 9, WS-163): the store, the hold and
// its queue, the loads, one read per task and the version rule of doc 0002 section 9, with
// no React. The board's module and the backlog's each give it a `LiveView`: how they load
// and how a change lands in what they show.
import { ApiFailure } from "@/lib/api-client";
import { DEFAULT_INTERFACE_LANGUAGE, type MessageKey, type T, translatorFor } from "@/lib/i18n";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import type { ProjectEvent } from "@/lib/schemas/events";
import type { Label } from "@/lib/schemas/labels";
import type { MoveTaskRequest, Task, TaskSummary } from "@/lib/schemas/tasks";

import { createPart, type PartControl, type PartReader } from "./part";
import { isNewer } from "./version";

export type LivePhase = "loading" | "error" | "ready";

/** The core's part of every view's snapshot. */
export interface LiveSnapshot {
  readonly phase: LivePhase;
  readonly reloading: boolean;
  readonly moving: boolean;
}

/** The calls the core makes itself; each view's port adds its loads. */
export interface LivePort {
  /** The full task; a failure is thrown as its `ApiFailure`, `404` when it is gone. */
  task(taskId: string): Promise<Task>;
  labels(): Promise<Label[]>;
  move(taskId: string, request: MoveTaskRequest): Promise<Task>;
}

/**
 * What a view tells its page: why a move failed, and that the project is archived. `t`
 * writes its sentences in the page's language; without it they are English (WS-182).
 */
export interface LivePage {
  announce: (message: string) => void;
  onArchived: () => void;
  t?: T | undefined;
}

const ENGLISH = translatorFor(DEFAULT_INTERFACE_LANGUAGE);

/** The commands every view takes, and its store, as the hooks wire them. */
export interface LiveSync<Snapshot> {
  getSnapshot: () => Snapshot;
  subscribe: (listener: () => void) => () => void;
  /** The stream opened: loads. */
  opened: () => void;
  /** The first load's fallback timer fired: loads, unless a load started. */
  fallback: () => void;
  /** The stream reconnected, and events may have been missed: loads. */
  reconnected: () => void;
  event: (event: ProjectEvent) => void;
  /** A drag starts (`true`) or ends (`false`). */
  hold: (on: boolean) => void;
  /** The task page saved or moved a task, as the API returned it. */
  taskChanged: (task: Task) => void;
  /** The task page deleted a task. */
  taskDeleted: (taskId: string) => void;
  reload: () => Promise<void>;
  /** The page's latest handlers. */
  setPage: (page: LivePage) => void;
  attach: () => void;
  /** Answers that land once detached change nothing and ask nothing more. */
  detach: () => void;
}

/**
 * How a view loads and how a change lands in what it shows. The core calls these; each
 * may call the core back through the `LiveCore` it was made with.
 */
export interface LiveView<Loaded> {
  /** Reads everything the view shows. */
  fetch: () => Promise<Loaded>;
  /** Shows a load's result, with the phase `ready`. */
  loaded: (result: Loaded) => void;
  /** The version of a task the view shows, or `null` when it does not show it. */
  heldVersion: (taskId: string) => number | null;
  /**
   * Shows a task newer than the one held (the version rule already met). `ordered` when
   * the change may have moved it within its list. A failure loads the whole view.
   */
  placeTask: (task: TaskSummary, ordered: boolean) => Promise<void>;
  /** Takes a deleted or gone task out. */
  remove: (taskId: string) => void;
  /** Takes the sub-task progress of a task read at the version held (WS-135). */
  withProgress: (task: TaskSummary) => void;
  /** Rewrites the labels the view shows (WS-108). */
  withLabels: (labels: readonly Label[]) => void;
  /** Whether a task-page change concerns the view; one that does not waits for its event. */
  shows: (task: Task) => boolean;
  /** A column changed. */
  columnChanged: () => void;
  /** Whether a column change loads the whole view (asked during a load, or held). */
  columnChangeLoads: boolean;
  /** After a hold or a load: what the view kept to read again, or drops when `whole`. */
  flushStale: (whole: boolean) => void;
}

/** What a view's own rules reach of the core. */
export interface LiveCore<State> {
  state: () => State;
  publish: (base: Partial<LiveSnapshot>, view?: Partial<State>) => void;
  isAttached: () => boolean;
  /** Whether a drag or a move is in progress. */
  isHeld: () => boolean;
  /** The load generation: one more for every load and every drag or move that began. */
  generation: () => number;
  /** Whether the view's first load has started. */
  started: () => boolean;
  load: () => Promise<void>;
  reload: () => Promise<void>;
  announce: (message: string) => void;
  /** The page's sentences, in its language. */
  t: () => T;
  /**
   * Saves a move under the hold (WS-082): `start` shows it at once, `moved` takes the
   * API's answer, `end` is what the view shows once it ends. A failure loads the whole
   * view, then says why. Answers whether it moved.
   */
  move: (
    taskId: string,
    request: MoveTaskRequest,
    steps: {
      key: string;
      start: () => void;
      moved: (task: TaskSummary) => Promise<void> | void;
      end?: Partial<State>;
    },
  ) => Promise<boolean>;
}

/** Events held during a drag, a move or a load; past this, the view loads instead. */
export const MAX_HELD = 200;

/** What waits for a drag, a move or a load to end: an event, or a change on the task page. */
type Held =
  | { kind: "event"; event: ProjectEvent }
  | { kind: "changed"; task: Task }
  | { kind: "deleted"; taskId: string };

export function summaryOf(task: Task): TaskSummary {
  const { description: _description, ...summary } = task;
  return summary;
}

/** What a failed move says was refreshed. */
export type LiveNoun = "board" | "backlog";

/** Each view's sentences for a failed move, whole, so a language need not compose them. */
const MOVE_FAILED: Record<LiveNoun, Record<"conflict" | "gone" | "other", MessageKey>> = {
  board: {
    conflict: "board.moveFailed.conflict",
    gone: "board.moveFailed.gone",
    other: "board.moveFailed.other",
  },
  backlog: {
    conflict: "backlog.moveFailed.conflict",
    gone: "backlog.moveFailed.gone",
    other: "backlog.moveFailed.other",
  },
};

function moveFailure(failure: unknown, key: string, noun: LiveNoun, t: T): string {
  // A refusal reads as on the task page (WS-144 section 9, WS-204); the view names the task.
  const sentences = MOVE_FAILED[noun];
  return problemSentence(failure, t, {
    fallback: sentences.other,
    overrides: { version_conflict: sentences.conflict, not_found: sentences.gone },
    values: { key },
  });
}

function isColumnChange(item: Held): boolean {
  return item.kind === "event" && item.event.type === "column.changed";
}

/**
 * The live sync of one view (WS-048, WS-082, WS-113, WS-123, WS-162, WS-163). Events and
 * task-page changes that arrive during a drag (`hold`), while a move is saved or while the
 * view loads wait until it is settled (the **hold**). Loads run one at a time, only the
 * latest applied, and none over a drag or a move: a reload asked for during either waits
 * until it ends. A task is read once at a time, and its read is applied only when no hold
 * is on and it is newer than what the view shows.
 *
 * The view's `part` (WS-205) is read on its own at the same open, fallback and reconnect,
 * hears the same events before the hold queues them, and its answers wait for the same hold.
 */
export function createLiveSync<State extends object, Loaded>({
  port,
  page: firstPage,
  noun,
  initial,
  view: makeView,
  part: partReader,
}: {
  port: LivePort;
  page: LivePage;
  noun: LiveNoun;
  initial: State;
  view: (core: LiveCore<State>) => LiveView<Loaded>;
  part: PartReader;
}): { core: LiveCore<State>; sync: LiveSync<LiveSnapshot & State>; part: PartControl } {
  let page = firstPage;
  let base: LiveSnapshot = { phase: "loading", reloading: false, moving: false };
  let own: State = initial;
  let snapshot: LiveSnapshot & State = { ...base, ...own };
  const listeners = new Set<() => void>();
  // Detached, an answer that lands changes nothing (read through `isAttached` after an
  // `await`, so the check is not narrowed away).
  const life = { attached: true };
  // What waits for a drag, a move or a load to end, whether too many arrived, and whether a
  // reload waits for the drag or the move to end (WS-082).
  const held = {
    dragging: false,
    moving: false,
    queue: [] as Held[],
    overflow: false,
    reload: false,
  };
  // The loads (WS-082): whether any has started, whether one runs, whether another was
  // asked for meanwhile, the generation whose result may be applied, and the running loop.
  const loader = {
    started: false,
    running: false,
    again: false,
    generation: 0,
    promise: null as Promise<void> | null,
  };
  // Tasks being read, and those to read again once that ends, with whether any of the
  // events that asked for it may have changed the task's order (WS-113).
  const fetching = new Set<string>();
  const again = new Map<string, boolean>();
  // Tasks whose read came back during a drag or a move: read again once it ends (WS-123
  // section 4).
  const staleTasks = new Map<string, boolean>();

  function isAttached(): boolean {
    return life.attached;
  }

  /** Whether another load was asked for, read through a function after an `await`. */
  function askedAgain(): boolean {
    return loader.again;
  }

  function isHeld(): boolean {
    return held.dragging || held.moving;
  }

  function changes<T extends object>(before: T, change: Partial<T>): boolean {
    return (Object.keys(change) as (keyof T)[]).some((key) => change[key] !== before[key]);
  }

  /** A new snapshot when something changed; the same one otherwise. */
  function publish(baseChange: Partial<LiveSnapshot>, viewChange: Partial<State> = {}) {
    if (!changes(base, baseChange) && !changes(own, viewChange)) return;
    base = { ...base, ...baseChange };
    own = { ...own, ...viewChange };
    snapshot = { ...base, ...own };
    if (!isAttached()) return;
    for (const listener of listeners) listener();
  }

  /**
   * Loads the whole view, one load at a time (WS-082). Asked for while one runs, it loads
   * once more after it, and only that last result (or error) is applied. A result whose
   * generation was superseded by a drag or a move is dropped. What is shown stays while it
   * loads.
   */
  function load(): Promise<void> {
    loader.started = true;
    if (loader.running) {
      loader.again = true;
      return loader.promise ?? Promise.resolve();
    }
    loader.running = true;
    publish({ reloading: true });
    const run = async () => {
      try {
        do {
          loader.again = false;
          const generation = ++loader.generation;
          let loaded: { result: Loaded } | null = null;
          try {
            loaded = { result: await view.fetch() };
          } catch {
            loaded = null;
          }
          if (!isAttached()) return;
          if (generation !== loader.generation || askedAgain()) continue;
          if (loaded === null) {
            publish({ phase: "error" });
          } else {
            view.loaded(loaded.result);
          }
        } while (askedAgain());
      } finally {
        loader.running = false;
        loader.promise = null;
        if (isAttached()) {
          publish({ reloading: held.reload });
          flush();
        }
      }
    };
    loader.promise = run();
    return loader.promise;
  }

  /** Loads the whole view again, once any drag or move has ended (WS-082). */
  function reload(): Promise<void> {
    if (isHeld()) {
      held.reload = true;
      publish({ reloading: true });
      return Promise.resolve();
    }
    return load();
  }

  /**
   * A drag or a move begins: a load in flight may predate it, so its result is dropped and
   * the view loads once the drag or the move has ended (WS-082).
   */
  function supersede() {
    // The part's answers wait for the same hold (WS-205).
    part.held();
    loader.generation++;
    if (loader.running) {
      loader.again = false;
      held.reload = true;
    }
  }

  /** The version rule, then the view's placement. */
  async function place(task: TaskSummary, ordered: boolean) {
    if (!isNewer(view.heldVersion(task.id), task.version)) return;
    await view.placeTask(task, ordered);
  }

  /** The task as the API holds it now; `null` when it is deleted or gone. */
  async function readTask(taskId: string): Promise<TaskSummary | null> {
    try {
      const loaded = await port.task(taskId);
      return loaded.deletedAt === null ? summaryOf(loaded) : null;
    } catch (failure) {
      if (!(failure instanceof ApiFailure && failure.status === 404)) throw failure;
      return null;
    }
  }

  /**
   * Reads a task again and shows it as it now is (WS-048 section 4). A `progress` read is
   * for a parent's sub-tasks (WS-133 section 7): its failure, or the task gone, changes
   * nothing. Nothing changes under a drag or a move: read again once it ends (WS-123
   * section 4).
   */
  async function readOnce(taskId: string, ordered: boolean, progress: boolean) {
    let task: TaskSummary | null;
    try {
      task = await readTask(taskId);
    } catch (failure) {
      if (progress) return;
      throw failure;
    }
    if (progress && task === null) return;
    if (!isAttached()) return;
    if (isHeld()) {
      staleTasks.set(taskId, (staleTasks.get(taskId) ?? false) || ordered);
      return;
    }
    if (task === null) {
      view.remove(taskId);
      return;
    }
    // The version held: a progress read, or one that came back during a hold and was read
    // again after it, takes its progress (WS-135 section 5; WS-162, owner on 2026-12-04).
    if (view.heldVersion(taskId) === task.version) {
      view.withProgress(task);
      return;
    }
    await place(task, ordered);
  }

  /**
   * One read per task at a time; an event that arrives during it reads once more after,
   * `ordered` if any of those events may have changed the order (WS-113). A failure other
   * than `404` loads the whole view.
   */
  async function refreshTask(taskId: string, ordered: boolean) {
    if (fetching.has(taskId)) {
      again.set(taskId, (again.get(taskId) ?? false) || ordered);
      return;
    }
    fetching.add(taskId);
    try {
      let next: boolean | undefined = ordered;
      while (next !== undefined) {
        await readOnce(taskId, next, false);
        next = again.get(taskId);
        again.delete(taskId);
      }
    } catch {
      if (isAttached()) await reload();
    } finally {
      fetching.delete(taskId);
      again.delete(taskId);
    }
  }

  /** Rewrites the labels from the project's labels (WS-108 section 4). */
  async function refreshLabels() {
    try {
      const labels = await port.labels();
      if (isAttached()) view.withLabels(labels);
    } catch {
      // The next label event, or a reload, brings them.
    }
  }

  function applyEvent(event: ProjectEvent) {
    switch (event.type) {
      case "task.deleted":
        view.remove(event.entityId);
        return;
      case "task.created":
      case "task.restored":
      case "task.updated":
      case "task.moved": {
        const version = view.heldVersion(event.entityId);
        if (isNewer(version, event.version)) {
          void refreshTask(event.entityId, event.type !== "task.updated");
        } else if (event.type === "task.updated" && version === event.version) {
          void readOnce(event.entityId, false, true);
        }
        return;
      }
      case "column.changed":
        view.columnChanged();
        return;
      case "label.changed":
        void refreshLabels();
        return;
      // The frame reads the project again (WS-049 section 2).
      case "project.changed":
      // Neither a card nor a row shows comments or epics.
      case "comment.created":
      case "epic.changed":
      // The view's part reads the sprints again, and the view loads after a start or a
      // completion (WS-144 section 9, WS-205); a task's change comes by its own event.
      case "sprint.changed":
        return;
    }
  }

  function apply(item: Held) {
    switch (item.kind) {
      case "event":
        applyEvent(item.event);
        return;
      case "changed":
        // On the event path (WT-18 decision 5): the version rule, then placed as a read is.
        // A gone view starts no load (WS-243).
        if (view.shows(item.task)) {
          void place(summaryOf(item.task), false).catch(() => {
            if (isAttached()) void reload();
          });
        }
        return;
      case "deleted":
        view.remove(item.taskId);
        return;
    }
  }

  /**
   * Applies what was held once no drag, move or load is in progress. A reload asked for
   * meanwhile, too many events or (where it loads) a column change loads the whole view
   * instead.
   */
  function flush() {
    if (isHeld() || loader.running) return;
    const queue = held.queue;
    const whole =
      held.overflow || held.reload || (view.columnChangeLoads && queue.some(isColumnChange));
    const tasks = [...staleTasks];
    held.queue = [];
    held.overflow = false;
    held.reload = false;
    staleTasks.clear();
    if (whole) {
      view.flushStale(true);
      void reload();
      return;
    }
    for (const item of queue) apply(item);
    // What came back during the drag or the move (WS-123 section 4).
    for (const [taskId, ordered] of tasks) void refreshTask(taskId, ordered);
    view.flushStale(false);
  }

  /** An event or a task-page change: applied now, or held until it can be. */
  function receive(item: Held) {
    if (!isHeld()) {
      // A column change during a load, where it loads, asks for one more load; anything
      // else waits for the snapshot, and then meets it through the version rule (WS-082).
      if (!loader.running || (view.columnChangeLoads && isColumnChange(item))) {
        apply(item);
        return;
      }
    }
    if (held.overflow) return;
    if (held.queue.length >= MAX_HELD) {
      held.queue = [];
      held.overflow = true;
      return;
    }
    held.queue.push(item);
  }

  /** The page's sentences, English until the page gives its own. */
  function pageT(): T {
    return page.t ?? ENGLISH;
  }

  const core: LiveCore<State> = {
    state: () => own,
    publish,
    isAttached,
    isHeld,
    generation: () => loader.generation,
    started: () => loader.started,
    load,
    reload,
    announce: (message) => {
      page.announce(message);
    },
    t: pageT,
    move: async (taskId, request, { key, start, moved, end = {} }) => {
      supersede();
      start();
      held.moving = true;
      try {
        const answer = summaryOf(await port.move(taskId, request));
        if (!isAttached()) return false;
        try {
          await moved(answer);
        } catch {
          held.reload = true;
        }
        return true;
      } catch (failure) {
        if (!isAttached()) return false;
        // This move owns the hold: its reload lands before the announcement.
        await load();
        page.announce(moveFailure(failure, key, noun, pageT()));
        if (failure instanceof ApiFailure && failure.code === "project_archived") page.onArchived();
        return false;
      } finally {
        held.moving = false;
        if (isAttached()) {
          publish({ moving: false }, end);
          flush();
          part.release();
        }
      }
    },
  };
  const view = makeView(core);
  const part = createPart(partReader, { isHeld, isAttached });

  const sync: LiveSync<LiveSnapshot & State> = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    opened: () => {
      void reload();
      part.opened();
    },
    fallback: () => {
      if (!loader.started) void reload();
      part.fallback();
    },
    reconnected: () => {
      void reload();
      part.opened();
    },
    // The part hears an event at once; only its answers wait for the hold.
    event: (event) => {
      part.event(event);
      receive({ kind: "event", event });
    },
    hold: (on) => {
      if (on) supersede();
      held.dragging = on;
      // Detached, a drag that ends asks nothing more.
      if (!on && isAttached()) {
        flush();
        part.release();
      }
    },
    taskChanged: (task) => {
      receive({ kind: "changed", task });
    },
    taskDeleted: (taskId) => {
      receive({ kind: "deleted", taskId });
    },
    reload,
    setPage: (next) => {
      page = next;
    },
    attach: () => {
      life.attached = true;
    },
    detach: () => {
      life.attached = false;
      part.detach();
    },
  };
  return { core, sync, part: part.control };
}
