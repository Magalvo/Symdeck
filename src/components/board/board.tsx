"use client";

import {
  type Announcements,
  type CollisionDetection,
  DndContext,
  type DragCancelEvent,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import { FilterFailed } from "@/components/filters/filter-failed";
import { BOARD_KEYS, fullIndex } from "@/components/filters/task-filter";
import { TaskFilterBar } from "@/components/filters/task-filter-bar";
import { keptIds, useTaskFilter } from "@/components/filters/use-task-filter";
import { useUrlTaskFilter } from "@/components/filters/use-url-task-filter";
import { useInterfaceLanguage } from "@/components/interface-language";
import { useProjectEventListener } from "@/components/projects/project-events";
import { useProject } from "@/components/projects/project-frame";
import { CompleteSprintDialog } from "@/components/sprints/complete-sprint-dialog";
import { sprintManagementUnavailable } from "@/components/sprints/messages";
import { NoActiveSprint, SprintHeader, SprintsStale } from "@/components/sprints/sprint-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { callApi } from "@/lib/api-client";
import type { Column } from "@/lib/schemas/columns";
import { getProjectContract } from "@/lib/schemas/projects";
import type { Sprint } from "@/lib/schemas/sprints";

import { type ShowEarlier, SortableColumn, StaticColumn } from "./board-column";
import { boardCollision } from "./collision";
import { DragAreaGone } from "./drag-area-gone";
import { ColumnsMenu, shownColumns, useHiddenColumns } from "./hidden-columns";
import { measureDroppable } from "./measure";
import {
  applyDrop,
  type Board as BoardState,
  type MenuMove,
  menuMoves,
  placeOf,
  targetOf,
} from "./moves";
import { NewTaskDialog } from "./new-task-dialog";
import { OverlayCard } from "./task-card";
import { useBoard } from "./use-board";

/**
 * Drop targets are measured on every render while dragging, and rounded to whole layout
 * units so that one measured mid-slide does not misdirect the next arrow key (WS-098).
 */
const MEASURING = {
  droppable: { strategy: MeasuringStrategy.Always, measure: measureDroppable },
};

/** Where a drop leaves a card, from the board as shown while dragging. */
function dropResult(shown: BoardState, activeId: string, overId: string): BoardState | null {
  const to = targetOf(shown, overId);
  if (to === null) return null;
  return applyDrop(shown, activeId, to.columnId, to.index);
}

/**
 * A project's kanban board (WS-037): columns in board order with their cards, "Add task"
 * per column, and drag and drop by pointer, touch and keyboard for people who may change
 * tasks while the project is not archived. In a project with sprints it shows the active
 * sprint above the columns, or an empty state when none is active (WS-144 section 7).
 */
export function Board({
  canWriteTasks,
  canManageSprints = false,
}: Readonly<{ canWriteTasks: boolean; canManageSprints?: boolean }>) {
  const dndId = useId();
  const { t } = useInterfaceLanguage();
  const { project, setProject } = useProject();
  const projectKey = project.key;
  const archived = project.archivedAt !== null;
  const writable = canWriteTasks && !archived;

  const reducedMotion = useReducedMotion();
  const [message, setMessage] = useState("");
  // The column a task is being added to, and the "Add task" button that gets the focus back.
  const [adding, setAdding] = useState<{ column: Column; opener: HTMLButtonElement } | null>(null);

  const refreshProject = useCallback(() => {
    callApi(getProjectContract, { params: { projectId: projectKey } }).then(
      setProject,
      () => undefined,
    );
  }, [projectKey, setProject]);

  const {
    phase,
    reloading,
    columns,
    board,
    moving,
    live,
    reload,
    added,
    drop,
    hold,
    earlier,
    showEarlier,
    sprints,
  } = useBoard({
    projectKey,
    announce: setMessage,
    onArchived: refreshProject,
    sprints: project.sprintsEnabled,
  });

  // The person's hidden columns (WS-227): only which columns are drawn changes; the board's
  // state and its live sync stay the shared board's, and a card's menu moves only to a
  // drawn column.
  const saveFailed = useCallback(() => {
    setMessage(t("board.columns.saveFailed"));
  }, [t]);
  const { hidden, setHidden } = useHiddenColumns(projectKey, saveFailed);
  const drawnColumns = useMemo(() => shownColumns(columns, hidden), [columns, hidden]);

  // The active sprint (WS-144 sections 7 and 9), part of the board's Live sync (WS-205): a
  // start or a completion, and turning sprints on or off, load the board again.
  const sprintsOn = project.sprintsEnabled;
  const sprint = sprintsOn ? sprints.active : null;
  const noSprint = sprintsOn && sprints.phase === "ready" && sprints.active === null;
  // Sprints that could not be read show their error and Retry, and, as with no active
  // sprint, no filter bar or columns to add tasks to (WS-237).
  const sprintsFailed = sprintsOn && sprints.phase === "error";
  const noTaskBoard = noSprint || sprintsFailed;
  const boardRegion = useRef<HTMLDivElement>(null);
  const [completing, setCompleting] = useState<{
    sprint: Sprint;
    opener: HTMLButtonElement;
  } | null>(null);
  const [completionPending, setCompletionPending] = useState(false);
  const completionOpener = completing?.opener;
  useEffect(() => {
    if (completionOpener === undefined) return;
    const region = boardRegion.current;
    // Both the completion dialog and its nested dialog can be removed by one live update.
    return () => {
      if (completionOpener.isConnected) completionOpener.focus();
      else if (region?.isConnected) region.focus();
    };
  }, [completionOpener]);

  // The filter (WS-120): the board shows the tasks the filtered list returns, in its order.
  const { filter, ignored, setFilter } = useUrlTaskFilter(BOARD_KEYS);
  const { matching, retry: retryFilter } = useTaskFilter({ projectKey, place: "board", filter });
  const filtered = matching !== "all";
  const visible = useMemo<BoardState>(() => {
    if (matching === "all") return board;
    const keep = keptIds(matching);
    return Object.fromEntries(
      Object.entries(board).map(([columnId, tasks]) => [
        columnId,
        tasks.filter((task) => keep.has(task.id)),
      ]),
    );
  }, [board, matching]);
  const people = useMemo(() => {
    const byId = new Map<string, { id: string; name: string }>();
    for (const tasks of Object.values(board)) {
      for (const task of tasks) {
        if (task.assignee !== null) byId.set(task.assignee.id, task.assignee);
      }
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [board]);
  /** A Done column's "Show earlier tasks", while earlier tasks are not loaded (WS-200). */
  function earlierOf(columnId: string): ShowEarlier {
    return earlier[columnId] === undefined ? null : () => showEarlier(columnId);
  }
  const count = (state: BoardState) =>
    Object.values(state).reduce((total, tasks) => total + tasks.length, 0);

  /** A place on the shown board, as the full board's index (WS-120 section 4). */
  function fullPlace(taskId: string, columnId: string, index: number): number {
    if (!filtered) return index;
    return fullIndex(board[columnId] ?? [], visible[columnId] ?? [], taskId, index);
  }

  // Someone archived or unarchived the project: the frame read it again (WS-049 section 2).
  // Only a change that follows a `project.changed` event is announced, since it changes what
  // the viewer may do (WS-048 section 6).
  const [remoteVersion, setRemoteVersion] = useState(0);
  useProjectEventListener({
    onEvent: (event) => {
      if (event.type === "project.changed") setRemoteVersion(event.version);
    },
  });
  const [shownArchived, setShownArchived] = useState(archived);
  if (shownArchived !== archived) {
    setShownArchived(archived);
    if (remoteVersion > 0 && project.version >= remoteVersion) {
      setMessage(t(archived ? "board.wasArchived" : "board.wasUnarchived"));
    }
  }

  if (completing !== null) {
    const sameSprint = sprint?.id === completing.sprint.id;
    if (!completionPending && (archived || !canManageSprints || !sameSprint)) {
      setCompleting(null);
      setMessage(
        archived || !canManageSprints
          ? sprintManagementUnavailable(archived, t)
          : t("board.sprint.noLongerActive", { sprint: completing.sprint.name }),
      );
    } else if (sameSprint && sprint !== completing.sprint) {
      setCompleting({ ...completing, sprint });
    }
  }

  // While a card is dragged the board is shown from `preview`, which follows the card
  // across columns; `drop` saves the result once it is released.
  const [preview, setPreviewState] = useState<BoardState | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const previewRef = useRef<BoardState | null>(null);
  const lastDrop = useRef<string>("");
  // The place last announced while dragging.
  const lastPlace = useRef<string>("");
  const shown = preview ?? visible;

  function setPreview(next: BoardState | null) {
    previewRef.current = next;
    setPreviewState(next);
  }

  // The board's drag area went away during a drag (the board turned read-only, failed to
  // load or lost its sprint, or a completion made here mounted it anew by `dragAreaKey`):
  // the drag ends as a cancel does, without giving the focus back (WS-238). It keeps its
  // identity, so it sets the preview's ref and state itself rather than calling `setPreview`.
  const [dragAreaKey, setDragAreaKey] = useState(0);
  const endInterrupted = useCallback(() => {
    previewRef.current = null;
    setPreviewState(null);
    setActiveId(null);
    hold(false);
  }, [hold]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function columnName(columnId: string): string {
    return columns.find((column) => column.id === columnId)?.name ?? t("board.drag.aColumn");
  }

  function keyOf(id: UniqueIdentifier): string {
    const current = previewRef.current ?? visible;
    const place = placeOf(current, String(id));
    const theCard = t("board.drag.theCard");
    return place === null ? theCard : (current[place.columnId]?.[place.index]?.key ?? theCard);
  }

  function positionText(current: BoardState, id: string): string {
    const place = placeOf(current, id);
    if (place === null) return "";
    const total = current[place.columnId]?.length ?? 0;
    return t("board.drag.place", {
      column: columnName(place.columnId),
      index: place.index + 1,
      total,
    });
  }

  const collisionDetection: CollisionDetection = (args) =>
    boardCollision(
      args,
      (taskId) => placeOf(previewRef.current ?? visible, taskId)?.columnId ?? null,
    );

  function onDragStart(event: DragStartEvent) {
    hold(true);
    setActiveId(String(event.active.id));
    setPreview(visible);
  }

  function onDragOver({ active, over }: DragOverEvent) {
    const current = previewRef.current;
    if (current === null || over === null) return;
    const from = placeOf(current, String(active.id));
    const to = targetOf(current, String(over.id));
    // Within its own column the sortable list shows the new place by itself.
    if (from === null || to === null || from.columnId === to.columnId) return;
    setPreview(applyDrop(current, String(active.id), to.columnId, to.index));
  }

  /**
   * A keyboard drag can carry a card into another column, which mounts it anew; the
   * keyboard is given back to it once it is shown in its new place.
   */
  function keepFocus(event: DragEndEvent | DragCancelEvent) {
    if (!(event.activatorEvent instanceof KeyboardEvent)) return;
    const id = String(event.active.id);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-task-id="${id}"]`)?.focus();
    });
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    const current = previewRef.current ?? visible;
    const id = String(active.id);
    setPreview(null);
    setActiveId(null);
    keepFocus(event);
    const result = over === null ? null : dropResult(current, id, String(over.id));
    const place = result === null ? null : placeOf(result, id);
    const was = placeOf(visible, id);
    if (
      result === null ||
      place === null ||
      (was !== null && was.columnId === place.columnId && was.index === place.index)
    ) {
      lastDrop.current = t("board.drag.inPlace", { key: keyOf(id) });
      hold(false);
      return;
    }
    lastDrop.current = t("board.drag.moved", {
      key: result[place.columnId]?.[place.index]?.key ?? t("board.drag.theCard"),
      place: positionText(result, id),
    });
    // The move holds the events itself until it is saved, so it starts before the drag's
    // hold ends and no held event lands between the drop and the move.
    void drop(id, place.columnId, fullPlace(id, place.columnId, place.index));
    hold(false);
  }

  function onDragCancel(event: DragCancelEvent) {
    keepFocus(event);
    endInterrupted();
  }

  /**
   * A move chosen in a card's menu (WS-111 section 2): saved as a drop is, announced in the
   * board's status region, and the keyboard is given back to the card's menu, also when the
   * card was mounted anew in another column.
   */
  function onMenuMove(taskId: string, { columnId, index }: MenuMove) {
    const result = applyDrop(visible, taskId, columnId, index);
    const key = keyOf(taskId);
    setMessage(t("board.drag.moved", { key, place: positionText(result, taskId) }));
    void drop(taskId, columnId, fullPlace(taskId, columnId, index));
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-card-menu="${taskId}"]`)?.focus();
    });
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      lastPlace.current = positionText(visible, String(active.id));
      return t("board.drag.pickedUp", { key: keyOf(active.id) });
    },
    onDragOver: ({ active, over }) => {
      const current = previewRef.current ?? visible;
      if (over === null) return t("board.drag.notOver", { key: keyOf(active.id) });
      const result = dropResult(current, String(active.id), String(over.id));
      if (result === null) return undefined;
      // Only a new place is announced, so "Picked up" is not hidden by the card's own place.
      const place = positionText(result, String(active.id));
      if (place === lastPlace.current) return undefined;
      lastPlace.current = place;
      return t("board.drag.over", { key: keyOf(active.id), place });
    },
    onDragEnd: () => lastDrop.current,
    onDragCancel: ({ active }) => t("board.drag.cancelled", { key: keyOf(active.id) }),
  };

  const activePlace = activeId === null ? null : placeOf(shown, activeId);
  const activeTask =
    activePlace === null ? undefined : shown[activePlace.columnId]?.[activePlace.index];
  // The dragged card's look follows the column it is over: never overdue in a done one.
  const activeDone =
    columns.find((column) => column.id === activePlace?.columnId)?.category === "done";

  return (
    <div
      ref={boardRegion}
      role="group"
      aria-label={t("board.label")}
      tabIndex={-1}
      className="grid min-w-0 gap-3"
    >
      {archived && <p className="text-sm text-muted-foreground">{t("board.archived")}</p>}
      <p role="status" aria-label={t("board.messages")} className="min-h-5 text-sm">
        {message}
      </p>
      {live === "paused" && (
        <p role="status" aria-label={t("board.live")} className="text-sm text-muted-foreground">
          {t("board.livePaused")}
        </p>
      )}

      {sprint !== null && (
        <SprintHeader
          key={sprint.id}
          sprint={sprint}
          className="max-w-3xl"
          actions={
            canManageSprints &&
            !archived && (
              <Button
                variant="outline"
                size="sm"
                onClick={(event) => {
                  setCompleting({ sprint, opener: event.currentTarget });
                }}
              >
                {t("board.sprint.complete")}
              </Button>
            )
          }
        />
      )}
      {sprintsFailed && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {t("board.sprint.loadFailed")}
          </p>
          <Button variant="outline" size="sm" onClick={() => void sprints.reload()}>
            {t("board.retry")}
          </Button>
        </div>
      )}
      {sprintsOn && sprints.stale && <SprintsStale onRetry={() => void sprints.reload()} />}
      {noSprint && <NoActiveSprint projectKey={projectKey} />}

      {phase === "ready" && !noTaskBoard && (
        <>
          <TaskFilterBar
            filter={filter}
            onChange={setFilter}
            people={people}
            projectKey={project.key}
            columns={columns}
            status={
              matching === "failed"
                ? undefined
                : t("board.match", { shown: count(visible), count: count(board) })
            }
            ignored={ignored}
          />
          {matching === "failed" && <FilterFailed onRetry={retryFilter} />}
          <div className="flex justify-end">
            <ColumnsMenu columns={columns} hidden={hidden} onChange={setHidden} />
          </div>
        </>
      )}

      {phase === "loading" && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t("board.loading")}</p>
          <div className="flex gap-3 overflow-hidden">
            <Skeleton className="h-40 w-72" />
            <Skeleton className="h-40 w-72" />
            <Skeleton className="h-40 w-72" />
          </div>
        </div>
      )}

      {phase === "error" && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {t("board.loadFailed")}
          </p>
          <Button variant="outline" size="sm" onClick={() => void reload()}>
            {t("board.retry")}
          </Button>
        </div>
      )}

      {phase === "ready" && !noTaskBoard && (
        <div
          role="region"
          aria-label={t("board.region")}
          tabIndex={0}
          className="flex min-w-0 items-start gap-3 overflow-x-auto rounded-lg pb-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {writable ? (
            <DndContext
              key={dragAreaKey}
              id={dndId}
              sensors={sensors}
              collisionDetection={collisionDetection}
              measuring={MEASURING}
              accessibility={{
                announcements,
                screenReaderInstructions: { draggable: t("board.drag.instructions") },
              }}
              onDragStart={onDragStart}
              onDragOver={onDragOver}
              onDragEnd={onDragEnd}
              onDragCancel={onDragCancel}
            >
              <DragAreaGone onGone={endInterrupted} />
              {drawnColumns.map((column) => (
                <SortableColumn
                  key={column.id}
                  column={column}
                  tasks={shown[column.id] ?? []}
                  filtered={filtered}
                  onShowEarlier={earlierOf(column.id)}
                  dragDisabled={moving}
                  onAdd={(opener) => {
                    setAdding({ column, opener });
                  }}
                  movesOf={(taskId) => menuMoves(shown, drawnColumns, taskId, t)}
                  onMove={onMenuMove}
                />
              ))}
              {/* With reduced motion the card neither glides between keyboard positions nor
                  animates to where it is dropped (WS-111 section 3). */}
              <DragOverlay {...(reducedMotion ? { transition: "none", dropAnimation: null } : {})}>
                {activeTask === undefined ? null : (
                  <OverlayCard task={activeTask} done={activeDone} />
                )}
              </DragOverlay>
            </DndContext>
          ) : (
            drawnColumns.map((column) => (
              <StaticColumn
                key={column.id}
                column={column}
                tasks={shown[column.id] ?? []}
                filtered={filtered}
                onShowEarlier={earlierOf(column.id)}
              />
            ))
          )}
        </div>
      )}

      {adding !== null && writable && (
        <NewTaskDialog
          projectKey={projectKey}
          column={adding.column}
          returnFocusTo={adding.opener}
          onOpenChange={(open) => {
            if (!open) setAdding(null);
          }}
          onCreated={(task) => {
            added(task);
            // In a project with sprints the task joins the active sprint (WS-141 section 4).
            const column = adding.column.name;
            setMessage(
              sprint === null
                ? t("board.added", { key: task.key, column })
                : t("board.addedToSprint", { key: task.key, sprint: sprint.name, column }),
            );
          }}
          onArchived={() => {
            setMessage(t("problems.project_archived"));
            refreshProject();
          }}
        />
      )}

      {completing !== null && (
        <CompleteSprintDialog
          projectKey={projectKey}
          sprint={completing.sprint}
          board={board}
          columns={columns}
          planned={sprints.planned}
          boardReady={phase === "ready" && !reloading}
          pending={completionPending}
          setPending={setCompletionPending}
          onClose={() => {
            setCompleting(null);
          }}
          onCompleted={(text) => {
            setMessage(text);
            // The sprint's cards leave the board: a drag of one ends (WS-238).
            setDragAreaKey((key) => key + 1);
            void sprints.reload();
            void reload();
          }}
          onCreated={sprints.put}
          onNoLongerActive={() => {
            setMessage(t("problems.sprint_not_active"));
            void sprints.reload();
            void reload();
          }}
          onStale={() => void sprints.reload()}
        />
      )}
    </div>
  );
}
