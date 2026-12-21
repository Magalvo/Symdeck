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
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { EllipsisIcon, PlayIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { type ReactNode, type RefObject, useEffect, useId, useMemo, useRef, useState } from "react";

import { OverlayRow, SortableBacklogRow, StaticBacklogRow } from "@/components/backlog/backlog-row";
import type { useBacklog } from "@/components/backlog/use-backlog";
import { boardCollision } from "@/components/board/collision";
import { measureDroppable } from "@/components/board/measure";
import { placeOf } from "@/components/board/moves";
import { fullIndex } from "@/components/filters/task-filter";
import { useInterfaceLanguage } from "@/components/interface-language";
import type { ShownSprints } from "@/components/live-sync/open-sprints";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { callApi } from "@/lib/api-client";
import type { T } from "@/lib/i18n";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import { deleteSprintContract, type Sprint, startSprintContract } from "@/lib/schemas/sprints";
import type { TaskSummary } from "@/lib/schemas/tasks";

import { CompletedSprints } from "./completed-sprints";
import { RowMenu } from "./row-menu";
import {
  dropInSection,
  dropRefusal,
  groupSections,
  positionText as sectionPositionText,
  type RowMove,
  rowMoves,
  sectionDroppableId,
  sectionMove,
  type Sections,
  sectionTarget,
  unknownSprintsOf,
  UNSCHEDULED,
} from "./sections";
import { SprintDialog } from "./sprint-dialog";
import { SprintDates, SprintGoal, SprintHeader, SprintsStale } from "./sprint-header";
import { DeleteSprintDialog, StartSprintDialog } from "./start-sprint-dialog";

/** Drop targets measured as on the board, rounded to whole layout units (WS-098). */
const MEASURING = {
  droppable: { strategy: MeasuringStrategy.Always, measure: measureDroppable },
};

/** "3 tasks · 5 points": a section's tasks and their points in the reader's language. */
function points(t: T, language: string, tasks: readonly TaskSummary[]): string {
  const sum = tasks.reduce((total, task) => total + (task.storyPoints ?? 0), 0);
  // In the reader's number format, as the task page writes story points (WS-184).
  return t("sprints.points", { count: sum, points: new Intl.NumberFormat(language).format(sum) });
}

/** An open dialog, with the element that gets the focus back when it closes. */
type Dialog =
  | { kind: "create"; opener: HTMLElement | null }
  | { kind: "edit" | "start" | "delete"; sprint: Sprint; opener: HTMLElement | null };

/** A planned sprint's menu: "Edit" and "Delete", for a Manager. */
function SprintMenu({
  sprint,
  onEdit,
  onDelete,
}: Readonly<{
  sprint: Sprint;
  onEdit: (opener: HTMLElement | null) => void;
  onDelete: (opener: HTMLElement | null) => void;
}>) {
  const { t } = useInterfaceLanguage();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={trigger}
        aria-label={t("board.menu.actions", { key: sprint.name })}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <EllipsisIcon aria-hidden="true" className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={() => {
            onEdit(trigger.current);
          }}
        >
          {t("sprints.edit")}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            onDelete(trigger.current);
          }}
        >
          {t("sprints.delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A section of the backlog: its header, then its rows or why it has none. */
function Section({
  heading,
  header,
  footer = null,
  children,
}: Readonly<{
  heading: string;
  header: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}>) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid w-full gap-2 rounded-xl bg-muted/50 p-2">
      <header className="grid gap-1 px-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={id} className="min-w-0 font-medium break-words">
            {heading}
          </h2>
          {header}
        </div>
      </header>
      {children}
      {footer}
    </section>
  );
}

/** The rows of a section, which accepts rows even when empty. */
function DroppableRows({
  sectionId,
  tasks,
  empty,
  children,
}: Readonly<{
  sectionId: string;
  tasks: readonly TaskSummary[];
  empty: string;
  children: ReactNode;
}>) {
  const { setNodeRef } = useDroppable({ id: sectionDroppableId(sectionId) });
  return (
    <SortableContext
      id={sectionId}
      items={tasks.map((task) => task.id)}
      strategy={verticalListSortingStrategy}
    >
      <div ref={setNodeRef} className="min-h-12">
        {tasks.length === 0 ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ol className="grid gap-2">{children}</ol>
        )}
      </div>
    </SortableContext>
  );
}

/**
 * The backlog of a project with sprints (WS-144 sections 4 to 6): the active sprint's
 * summary, a section per planned sprint, the unscheduled tasks, then the completed sprints.
 * Tasks move between sections by pointer, touch and keyboard, and with each row's "Move to"
 * menu, each move one request; a Manager creates, edits, deletes and starts sprints here.
 */
export function SprintBacklog({
  projectKey,
  backlog,
  tasks,
  filtered,
  writable,
  manageable,
  sprints,
  announce,
  addButton,
  onAdd,
}: Readonly<{
  projectKey: string;
  backlog: ReturnType<typeof useBacklog>;
  /** The tasks the filter keeps, in backlog order. */
  tasks: readonly TaskSummary[];
  filtered: boolean;
  /** Whether tasks may be moved: `tasks:write` on a project that is not archived. */
  writable: boolean;
  /** Whether sprints may be managed: `sprints:manage` on a project that is not archived. */
  manageable: boolean;
  sprints: ShownSprints;
  announce: (message: string) => void;
  addButton: RefObject<HTMLButtonElement | null>;
  onAdd: (opener: HTMLButtonElement) => void;
}>) {
  const { language, t } = useInterfaceLanguage();
  const dndId = useId();
  const { tasks: allTasks, columns, moving, sending, place, moveToBoard, reload } = backlog;
  // The backlog's one hold holds its events and what is read of the sprints (WS-205).
  const { hold } = backlog;
  const { planned, active, refresh } = sprints;

  const full = useMemo(() => groupSections(allTasks, planned), [allTasks, planned]);
  const visible = useMemo(() => groupSections(tasks, planned), [tasks, planned]);

  // Sprints the page does not know (WS-148 section 4): each set of them asks for one read.
  const unknown = useMemo(() => unknownSprintsOf(allTasks, planned), [allTasks, planned]);
  const unknownIds =
    sprints.phase === "ready"
      ? unknown
          .map((item) => item.id)
          .sort()
          .join(" ")
      : "";
  useEffect(() => {
    if (unknownIds !== "") refresh();
  }, [refresh, unknownIds]);

  const [dialog, setDialog] = useState<Dialog | null>(null);
  // A sprint was just started here: the page offers the way to the board.
  const [started, setStarted] = useState(false);

  // While a row is dragged the sections are shown from `preview`, which follows it across
  // sections, as the board does (WS-037 section 5).
  const [preview, setPreviewState] = useState<Sections | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const previewRef = useRef<Sections | null>(null);
  const lastDrop = useRef("");
  const lastPlace = useRef("");
  const shown = preview ?? visible;

  function setPreview(next: Sections | null) {
    previewRef.current = next;
    setPreviewState(next);
  }

  // A list that goes away during a drag never ends it.
  useEffect(
    () => () => {
      hold(false);
    },
    [hold, writable],
  );

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function taskOf(id: UniqueIdentifier): TaskSummary | undefined {
    return allTasks.find((task) => task.id === String(id));
  }

  function keyOf(id: UniqueIdentifier): string {
    return taskOf(id)?.key ?? t("backlog.drag.theTask");
  }

  /** Saves a move to `index` of a section, as shown; the filter's hidden rows stay put. */
  async function moveTo(taskId: string, sectionId: string, index: number) {
    const at = filtered
      ? fullIndex(full[sectionId] ?? [], visible[sectionId] ?? [], taskId, index)
      : index;
    const move = sectionMove(allTasks, planned, taskId, sectionId, at);
    if (move === null) return;
    await place(taskId, move.after, move.request);
  }

  const collisionDetection: CollisionDetection = (args) =>
    boardCollision(
      args,
      (taskId) => placeOf(previewRef.current ?? visible, taskId)?.columnId ?? null,
    );

  function keepFocus(event: DragEndEvent | DragCancelEvent) {
    if (!(event.activatorEvent instanceof KeyboardEvent)) return;
    const id = String(event.active.id);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-task-id="${id}"]`)?.focus();
    });
  }

  /** Why a drop of `id` over `overId` is refused, from the sections as shown. */
  function refusal(current: Sections, id: string, overId: string): string | null {
    const task = taskOf(id);
    const from = placeOf(visible, id);
    const to = sectionTarget(current, overId);
    if (task === undefined || from === null || to === null) return null;
    return dropRefusal(task, from.columnId, to.columnId, t);
  }

  function onDragStart(event: DragStartEvent) {
    hold(true);
    setActiveId(String(event.active.id));
    setPreview(visible);
  }

  function onDragOver({ active: dragged, over }: DragOverEvent) {
    const current = previewRef.current;
    if (current === null || over === null) return;
    const id = String(dragged.id);
    const from = placeOf(current, id);
    const to = sectionTarget(current, String(over.id));
    if (from === null || to === null || from.columnId === to.columnId) return;
    if (refusal(current, id, String(over.id)) !== null) return;
    setPreview(dropInSection(current, planned, id, to.columnId, to.index));
  }

  function onDragEnd(event: DragEndEvent) {
    const { active: dragged, over } = event;
    const current = previewRef.current ?? visible;
    const id = String(dragged.id);
    setPreview(null);
    setActiveId(null);
    keepFocus(event);
    const refused = over === null ? null : refusal(current, id, String(over.id));
    if (refused !== null) {
      lastDrop.current = refused;
      announce(refused);
      hold(false);
      return;
    }
    const to = over === null ? null : sectionTarget(current, String(over.id));
    const result = to === null ? null : dropInSection(current, planned, id, to.columnId, to.index);
    const at = result === null ? null : placeOf(result, id);
    const was = placeOf(visible, id);
    if (
      result === null ||
      at === null ||
      (was !== null && was.columnId === at.columnId && was.index === at.index)
    ) {
      lastDrop.current = t("board.drag.inPlace", { key: keyOf(id) });
      hold(false);
      return;
    }
    lastDrop.current = t("board.drag.moved", {
      key: keyOf(id),
      place: sectionPositionText(result, planned, id, undefined, t),
    });
    // The move holds the events itself until it is saved, so it starts before the drag's
    // hold ends and no held event lands between the drop and the move.
    void moveTo(id, at.columnId, at.index);
    hold(false);
  }

  function onDragCancel(event: DragCancelEvent) {
    setPreview(null);
    setActiveId(null);
    keepFocus(event);
    hold(false);
  }

  const announcements: Announcements = {
    onDragStart: ({ active: dragged }) => {
      lastPlace.current = sectionPositionText(visible, planned, String(dragged.id), undefined, t);
      return t("board.drag.pickedUp", { key: keyOf(dragged.id) });
    },
    onDragOver: ({ active: dragged, over }) => {
      const current = previewRef.current ?? visible;
      const id = String(dragged.id);
      if (over === null) return t("sprints.drag.notOver", { key: keyOf(id) });
      const refused = refusal(current, id, String(over.id));
      const to = sectionTarget(current, String(over.id));
      const place =
        refused ?? (to === null ? "" : sectionPositionText(current, planned, id, to, t));
      if (place === "" || place === lastPlace.current) return undefined;
      lastPlace.current = place;
      return refused ?? t("board.drag.over", { key: keyOf(id), place });
    },
    onDragEnd: () => lastDrop.current,
    onDragCancel: ({ active: dragged }) => t("board.drag.cancelled", { key: keyOf(dragged.id) }),
  };

  /**
   * A move chosen in a row's menu: saved as a drop is, announced, and the keyboard given
   * back to the row's menu, also when the row was mounted anew in another section.
   */
  function onMenuMove(task: TaskSummary, move: RowMove) {
    if (move.sectionId === null) {
      void moveToBoard(task.id).then(() => {
        addButton.current?.focus();
      });
      return;
    }
    const to = { columnId: move.sectionId, index: move.index };
    announce(
      t("board.drag.moved", {
        key: task.key,
        place: sectionPositionText(visible, planned, task.id, to, t),
      }),
    );
    void moveTo(task.id, move.sectionId, move.index);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-row-menu="${task.id}"]`)?.focus();
    });
  }

  async function start(sprint: Sprint) {
    try {
      await callApi(startSprintContract, {
        params: { sprintId: sprint.id },
        body: { version: sprint.version },
      });
      announce(t("sprints.started", { name: sprint.name }));
      setStarted(true);
    } catch (failure) {
      announce(
        problemSentence(failure, t, {
          fallback: "sprints.failed.start",
          overrides: {
            version_conflict: "sprints.failed.startConflict",
            not_found: "sprints.deleted",
            sprint_completed: "sprints.failed.completed",
          },
          values: { name: sprint.name },
        }),
      );
    }
    // Its tasks went to the board: the sprints and the backlog are read again either way.
    void sprints.reload();
    void reload();
  }

  async function remove(sprint: Sprint) {
    try {
      await callApi(deleteSprintContract, { params: { sprintId: sprint.id } });
      sprints.remove(sprint.id);
      announce(t("sprints.deleted", { name: sprint.name }));
    } catch (failure) {
      announce(
        problemSentence(failure, t, {
          fallback: "sprints.failed.delete",
          overrides: { not_found: "sprints.deleted", sprint_completed: "sprints.failed.completed" },
          values: { name: sprint.name },
        }),
      );
      void sprints.reload();
    }
    // Its tasks went back to the backlog, unscheduled.
    void reload();
  }

  if (sprints.phase === "loading") {
    return (
      <div className="grid gap-2">
        <p className="text-sm text-muted-foreground">{t("sprints.loading")}</p>
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (sprints.phase === "error") {
    return (
      <div className="flex items-center gap-2">
        <p role="alert" className="text-sm text-destructive">
          {t("sprints.loadFailed")}
        </p>
        <Button variant="outline" size="sm" onClick={() => void sprints.reload()}>
          {t("board.retry")}
        </Button>
      </div>
    );
  }

  function rowsOf(sectionId: string): ReactNode {
    const rows = shown[sectionId] ?? [];
    if (!writable) return rows.map((task) => <StaticBacklogRow key={task.id} task={task} />);
    return rows.map((task) => (
      <SortableBacklogRow
        key={task.id}
        task={task}
        disabled={moving}
        sending={sending === task.id}
        action={
          <RowMenu
            taskId={task.id}
            taskKey={task.key}
            moves={rowMoves(shown, planned, task.id, active !== null, t)}
            disabled={moving || sending === task.id}
            onMove={(move) => {
              onMenuMove(task, move);
            }}
          />
        }
      />
    ));
  }

  function list(sectionId: string, empty: string): ReactNode {
    const rows = shown[sectionId] ?? [];
    const text = filtered && (full[sectionId]?.length ?? 0) > 0 ? t("board.column.noMatch") : empty;
    if (writable) {
      return (
        <DroppableRows sectionId={sectionId} tasks={rows} empty={text}>
          {rowsOf(sectionId)}
        </DroppableRows>
      );
    }
    return rows.length === 0 ? (
      <p className="px-1 py-2 text-sm text-muted-foreground">{text}</p>
    ) : (
      <ol className="grid gap-2">{rowsOf(sectionId)}</ol>
    );
  }

  const plannedSections = planned.map((sprint) => {
    const sprintTasks = full[sprint.id] ?? [];
    return (
      <Section
        key={sprint.id}
        heading={sprint.name}
        header={
          <>
            <span className="text-xs text-muted-foreground">
              {`${t("board.column.tasks", { count: sprintTasks.length })} · ${points(t, language, sprintTasks)}`}
            </span>
            {manageable && (
              <span className="ml-auto flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(event) => {
                    setDialog({ kind: "start", sprint, opener: event.currentTarget });
                  }}
                >
                  <PlayIcon aria-hidden="true" />
                  {`${t("sprints.start")} `}
                  <span className="sr-only">{sprint.name}</span>
                </Button>
                <SprintMenu
                  sprint={sprint}
                  onEdit={(opener) => {
                    setDialog({ kind: "edit", sprint, opener });
                  }}
                  onDelete={(opener) => {
                    setDialog({ kind: "delete", sprint, opener });
                  }}
                />
              </span>
            )}
            <div className="grid w-full gap-1">
              <SprintDates sprint={sprint} />
              <SprintGoal goal={sprint.goal} />
            </div>
          </>
        }
      >
        {list(sprint.id, writable ? t("sprints.empty.writable") : t("sprints.empty"))}
      </Section>
    );
  });

  // Read-only: what they hold can be moved once the sprints are read again.
  const unknownSections = unknown.map(({ id, name }) => {
    const rows = shown[id] ?? [];
    return (
      <Section
        key={id}
        heading={name}
        header={
          <span className="text-xs text-muted-foreground">
            {t("board.column.tasks", { count: (full[id] ?? []).length })}
          </span>
        }
      >
        {rows.length === 0 ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">{t("board.column.noMatch")}</p>
        ) : (
          <ol className="grid gap-2">
            {rows.map((task) => (
              <StaticBacklogRow key={task.id} task={task} />
            ))}
          </ol>
        )}
      </Section>
    );
  });

  const unscheduled = (
    <Section
      heading={t("backlog.heading")}
      header={
        <span className="ml-auto text-xs text-muted-foreground">
          {t("board.column.tasks", { count: (shown[UNSCHEDULED] ?? []).length })}
        </span>
      }
      footer={
        writable && (
          <Button
            ref={addButton}
            variant="ghost"
            size="sm"
            className="justify-start"
            onClick={(event) => {
              onAdd(event.currentTarget);
            }}
          >
            <PlusIcon aria-hidden="true" />
            {t("board.column.add")}
          </Button>
        )
      }
    >
      {list(UNSCHEDULED, t("sprints.noUnscheduled"))}
    </Section>
  );

  const activeTask = activeId === null ? undefined : taskOf(activeId);
  const firstColumn = columns[0]?.name ?? t("sprints.firstColumn");

  return (
    <div className="grid min-w-0 gap-3">
      {sprints.stale && <SprintsStale onRetry={() => void sprints.reload()} />}
      {started && (
        <p className="text-sm">
          <Link href={`/projects/${projectKey}`} className="underline underline-offset-4">
            {t("sprints.goToBoard")}
          </Link>
        </p>
      )}
      {active === null ? (
        <p className="text-sm text-muted-foreground">{t("sprints.noActive")}</p>
      ) : (
        <SprintHeader
          sprint={active}
          className="max-w-none bg-muted/50"
          actions={
            <>
              {manageable && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(event) => {
                    setDialog({ kind: "edit", sprint: active, opener: event.currentTarget });
                  }}
                >
                  {`${t("sprints.edit")} `}
                  <span className="sr-only">{active.name}</span>
                </Button>
              )}
              <Button variant="outline" size="sm" asChild>
                <Link href={`/projects/${projectKey}`}>{t("sprints.openBoard")}</Link>
              </Button>
            </>
          }
        />
      )}
      {manageable && (
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={(event) => {
              setDialog({ kind: "create", opener: event.currentTarget });
            }}
          >
            <PlusIcon aria-hidden="true" />
            {t("sprints.create")}
          </Button>
        </div>
      )}

      {writable ? (
        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={collisionDetection}
          measuring={MEASURING}
          accessibility={{
            announcements,
            screenReaderInstructions: { draggable: t("sprints.drag.instructions") },
          }}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          {plannedSections}
          {unknownSections}
          {unscheduled}
          <DragOverlay>
            {activeTask === undefined ? null : <OverlayRow task={activeTask} />}
          </DragOverlay>
        </DndContext>
      ) : (
        <>
          {plannedSections}
          {unknownSections}
          {unscheduled}
        </>
      )}

      <CompletedSprints projectKey={projectKey} />

      {dialog?.kind === "create" && (
        <SprintDialog
          projectKey={projectKey}
          sprint={null}
          returnFocusTo={dialog.opener}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onSaved={(saved) => {
            sprints.put(saved);
            announce(t("sprints.created", { name: saved.name }));
          }}
        />
      )}
      {dialog?.kind === "edit" && (
        <SprintDialog
          projectKey={projectKey}
          sprint={dialog.sprint}
          returnFocusTo={dialog.opener}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onSaved={(saved) => {
            sprints.put(saved);
            announce(t("sprints.saved", { name: saved.name }));
          }}
        />
      )}
      {dialog?.kind === "start" && (
        <StartSprintDialog
          sprint={dialog.sprint}
          taskCount={(full[dialog.sprint.id] ?? []).length}
          firstColumn={firstColumn}
          returnFocusTo={dialog.opener}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onConfirm={() => void start(dialog.sprint)}
        />
      )}
      {dialog?.kind === "delete" && (
        <DeleteSprintDialog
          sprint={dialog.sprint}
          taskCount={(full[dialog.sprint.id] ?? []).length}
          returnFocusTo={dialog.opener}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onConfirm={() => void remove(dialog.sprint)}
        />
      )}
    </div>
  );
}
