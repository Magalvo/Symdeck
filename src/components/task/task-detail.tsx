"use client";

import { EllipsisIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { isNewer } from "@/components/board/live";
import { useInterfaceLanguage } from "@/components/interface-language";
import { useProjectEventListener } from "@/components/projects/project-events";
import { useProject } from "@/components/projects/project-frame";
import { listOpenSprints } from "@/components/sprints/api";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useNewestRead } from "@/hooks/use-newest-read";
import { ApiFailure, callApi, conflictCurrent, everyPage } from "@/lib/api-client";
import type { MessageKey, MessageValues } from "@/lib/i18n";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import type { Page } from "@/lib/paged-list";
import type { ActivityPage } from "@/lib/schemas/activity";
import { type Column, listColumnsContract } from "@/lib/schemas/columns";
import { type Epic, listEpicsContract } from "@/lib/schemas/epics";
import { type Label, listLabelsContract } from "@/lib/schemas/labels";
import { getProjectContract } from "@/lib/schemas/projects";
import type { Sprint } from "@/lib/schemas/sprints";
import { type BugReport, listBugReportsContract } from "@/lib/schemas/task-bug-reports";
import {
  deleteTaskContract,
  getTaskContract,
  moveTaskContract,
  type Task,
  updateTaskContract,
} from "@/lib/schemas/tasks";
import { listTeamsContract, type TeamSummary } from "@/lib/schemas/teams";

import { ActivitySection } from "./activity-section";
import { listActivity } from "./api";
import { AttachmentsSection } from "./attachments-section";
import { BugSection } from "./bug-section";
import { DetailsSection } from "./details-section";
import { announceTaskChanged, announceTaskDeleted } from "./events";
import { LinksSection } from "./links-section";
import { SubtasksSection } from "./subtasks-section";

export interface TaskDetailProps {
  taskKey: string;
  mode: "page" | "dialog";
  canWriteTasks: boolean;
  canWriteLabels: boolean;
  canComment: boolean;
  canDeleteAny: boolean;
  canDeleteOwn: boolean;
  accountId: string;
}

function ReservationHolder({ holder }: { holder: NonNullable<Task["workItemReservation"]> }) {
  const { t } = useInterfaceLanguage();
  const deadline = Date.parse(holder.expiresAt);
  const [expired, setExpired] = useState(() => Date.now() >= deadline);
  useEffect(() => {
    const timeout = window.setTimeout(
      () => {
        setExpired(true);
      },
      Math.max(0, deadline - Date.now()),
    );
    return () => {
      window.clearTimeout(timeout);
    };
  }, [deadline]);

  if (expired) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {t("taskPage.reservedBy", { name: holder.name })}
    </p>
  );
}

interface Loaded {
  task: Task;
  columns: Column[];
  teams: TeamSummary[];
  epics: Epic[];
  /** The active and planned sprints, read only for someone who edits in a sprint project. */
  sprints: Sprint[];
  /** The project's labels, read only for someone who edits (WS-108). */
  labels: Label[];
  activity: ActivityPage;
  /** The first page of reports, read only for a task that has some (WS-091 section 5). */
  reports: Page<BugReport> | null;
}

type Phase = "loading" | "missing" | "error" | "ready";

/**
 * A task: its fields, description, column, comments and deletion (WS-038). The same screen
 * is a full page and, from the board, a dialog over it. The data is read through the API.
 */
export function TaskDetail({
  taskKey,
  mode,
  canWriteTasks,
  canWriteLabels,
  canComment,
  canDeleteAny,
  canDeleteOwn,
  accountId,
}: Readonly<TaskDetailProps>) {
  const router = useRouter();
  const { t } = useInterfaceLanguage();
  const { project, setProject } = useProject();
  const [phase, setPhase] = useState<Phase>("loading");
  const [data, setData] = useState<Loaded | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState(0);
  const [attachmentRevision, setAttachmentRevision] = useState(0);
  // Live (WS-049 section 3): unsaved edits in the form, the version saves stay based on
  // after someone else changed the task, and whether it was deleted meanwhile.
  const [dirty, setDirty] = useState(false);
  const [saveVersion, setSaveVersion] = useState<number | null>(null);
  const [deleted, setDeleted] = useState(false);

  // The latest task version and edit state, read by the live handlers after an `await`;
  // and a newer version heard of while a write of this screen was running, checked when it
  // ends, since that event may be the write's own (WS-049 section 3).
  const live = useRef({ version: 0, dirty: false, busy: false, pending: 0 });
  useEffect(() => {
    live.current.dirty = dirty;
    if (data !== null) live.current.version = Math.max(live.current.version, data.task.version);
  });

  // The sprint options, and the task's own sprint, read again on a sprint change (WS-241).
  const sprintReads = useNewestRead();
  const sprintOfTaskReads = useNewestRead();
  const reservationReads = useNewestRead();

  const archived = project.archivedAt !== null;
  const editable = canWriteTasks && !archived && !deleted;
  const readsSprints = canWriteTasks && project.sprintsEnabled;

  const load = useCallback(async (): Promise<Loaded | "missing"> => {
    let task: Task;
    try {
      task = await callApi(getTaskContract, { params: { taskId: taskKey } });
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 404) return "missing";
      throw failure;
    }
    if (task.projectId !== project.id) return "missing";
    const [columns, activity, teams, epics, sprints, labels, reports] = await Promise.all([
      callApi(listColumnsContract, { params: { projectId: project.key } }),
      listActivity(taskKey),
      canWriteTasks ? everyPage(listTeamsContract) : Promise.resolve([]),
      canWriteTasks
        ? everyPage(listEpicsContract, { params: { projectId: project.key } })
        : Promise.resolve([]),
      readsSprints ? listOpenSprints(project.key) : Promise.resolve([]),
      canWriteTasks
        ? callApi(listLabelsContract, { params: { projectId: project.key } }).then(
            (list) => list.items,
          )
        : Promise.resolve([]),
      task.occurrences > 0
        ? callApi(listBugReportsContract, { params: { taskId: taskKey } })
        : Promise.resolve(null),
    ]);
    return {
      task,
      columns: columns.items,
      teams,
      epics,
      sprints,
      labels,
      activity,
      reports,
    };
  }, [taskKey, project.id, project.key, canWriteTasks, readsSprints]);

  const show = useCallback((loaded: Loaded | "missing") => {
    if (loaded === "missing") {
      setPhase("missing");
      return;
    }
    setData(loaded);
    setPhase("ready");
  }, []);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (loaded) => {
        if (!cancelled) show(loaded);
      },
      () => {
        if (!cancelled) setPhase("error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [load, show]);

  function retry() {
    setPhase("loading");
    load().then(show, () => {
      setPhase("error");
    });
  }

  function setTask(task: Task) {
    live.current.version = task.version;
    setData((current) =>
      current === null
        ? current
        : {
            ...current,
            task: {
              ...task,
              workItemReservation:
                task.workItemReservation === undefined
                  ? current.task.workItemReservation
                  : task.workItemReservation,
            },
          },
    );
  }

  /** Marks a write of this screen running or done; a version heard of meanwhile is read then. */
  function setWriting(writing: boolean) {
    live.current.busy = writing;
    setBusy(writing);
    if (writing) return;
    const heard = live.current.pending;
    live.current.pending = 0;
    if (isNewer(live.current.version, heard)) refresh();
  }

  /** A write the API accepted: shown, announced and passed on to the board. */
  function saved(task: Task, text: string) {
    setSaveVersion(null);
    setTask(task);
    setMessage(text);
    announceTaskChanged(task);
  }

  /**
   * A link this page added or removed (WS-136 sections 3 and 4): shown like a save, but a
   * version kept for a change elsewhere stays kept, since a link touches no field of the
   * form, so the next save still shows the other person's version first.
   */
  function linked(task: Task, text: string) {
    setTask(task);
    setMessage(text);
    announceTaskChanged(task);
  }

  /**
   * The task read after this page removed a link: only that removal when the version is one
   * higher, a change elsewhere too when it is higher still (WS-136 section 4).
   */
  function linkRemoved(current: Task, alreadyRemoved: boolean) {
    const held = live.current.version;
    if (alreadyRemoved || current.version !== held + 1) {
      if (isNewer(held, current.version)) changedElsewhere(current);
      if (alreadyRemoved) setMessage(t("taskPage.status.linkAlreadyRemoved"));
      return;
    }
    linked(current, t("taskPage.status.linkRemoved"));
  }

  function conflict(current: Task) {
    setSaveVersion(null);
    setConflicts((count) => count + 1);
    setTask(current);
    setMessage(t("taskPage.status.conflict"));
    announceTaskChanged(current);
  }

  function failed(failure: unknown, fallback: MessageKey, values?: MessageValues) {
    // The project was archived meanwhile: the page reads it again to turn read-only.
    if (failure instanceof ApiFailure && failure.code === "project_archived") {
      callApi(getProjectContract, { params: { projectId: project.key } }).then(
        setProject,
        () => undefined,
      );
    }
    setMessage(
      problemSentence(failure, t, {
        fallback,
        overrides: {
          has_subtasks: "taskPage.problem.hasSubtasks",
          invalid_request: "taskPage.problem.invalid",
        },
        values,
      }),
    );
  }

  /**
   * A newer version written by someone else (WT-04 decision 10). With unsaved edits the form
   * keeps them and takes the other fields, but saves stay on the version the viewer started
   * from, so the next save gets the conflict and shows their version first.
   */
  function changedElsewhere(current: Task) {
    const held = live.current.version;
    if (live.current.dirty) {
      setSaveVersion((version) => version ?? held);
      setMessage(t("taskPage.status.changedWhileEditing"));
    } else {
      setMessage(t("taskPage.status.changed"));
    }
    setTask(current);
  }

  /** The project's labels, read again; the picker shows them at once. */
  async function reloadLabels(): Promise<readonly Label[]> {
    const { items } = await callApi(listLabelsContract, { params: { projectId: project.key } });
    setData((current) => (current === null ? current : { ...current, labels: items }));
    return items;
  }

  function addLabel(label: Label) {
    setData((current) =>
      current === null
        ? current
        : {
            ...current,
            labels: [...current.labels, label].sort((a, b) =>
              a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
            ),
          },
    );
  }

  /**
   * A label was renamed, recoloured or deleted: the task's labels are read again. A rename
   * does not change the task's version, so only its labels are taken.
   */
  function refreshLabelsOfTask() {
    callApi(getTaskContract, { params: { taskId: taskKey } }).then(
      (current) => {
        setData((held) =>
          held?.task.id === current.id
            ? { ...held, task: { ...held.task, labels: current.labels } }
            : held,
        );
      },
      () => undefined,
    );
  }

  /**
   * A sprint changed: the task is read again and only its sprint taken, since a rename does
   * not change the task's version (WS-241 section 4). A newer task shown meanwhile, read for
   * a change of the task, already holds its sprint and is kept.
   */
  function refreshSprintOfTask() {
    const isNewest = sprintOfTaskReads.start();
    callApi(getTaskContract, { params: { taskId: taskKey } }).then(
      (current) => {
        if (!isNewest()) return;
        setData((held) =>
          held?.task.id === current.id && current.version >= held.task.version
            ? { ...held, task: { ...held.task, sprint: current.sprint } }
            : held,
        );
      },
      () => undefined,
    );
  }

  /** The open sprints the select offers, read again: only the newest answer is shown. */
  function refreshSprints() {
    const isNewest = sprintReads.start();
    listOpenSprints(project.key).then(
      (sprints) => {
        if (!isNewest()) return;
        setData((current) => (current === null ? current : { ...current, sprints }));
      },
      () => undefined,
    );
  }

  /**
   * The task's sub-tasks changed: its own `task.updated` with the version held (WS-133
   * section 7), or an event of one of its sub-tasks. A same-version event can also carry
   * a reservation change (WS-247). Refresh these fields without touching form edits.
   */
  function refreshSubtasks() {
    const isNewestReservation = reservationReads.start();
    callApi(getTaskContract, { params: { taskId: taskKey } }).then(
      (current) => {
        setData((held) =>
          held?.task.id === current.id
            ? {
                ...held,
                task: {
                  ...held.task,
                  subtasks: current.subtasks,
                  subtaskList: current.subtaskList,
                  workItemReservation: isNewestReservation()
                    ? current.workItemReservation
                    : held.task.workItemReservation,
                },
              }
            : held,
        );
      },
      () => undefined,
    );
  }

  /** Reads the task again after an event or a reconnect, and shows what it finds. */
  function refresh() {
    const isNewestReservation = reservationReads.start();
    callApi(getTaskContract, { params: { taskId: taskKey } }).then(
      (current) => {
        if (current.deletedAt !== null) {
          setDeleted(true);
          setMessage(t("taskPage.status.deleted"));
          return;
        }
        const freshestReservation = isNewestReservation();
        if (freshestReservation) {
          setData((held) =>
            held?.task.id === current.id
              ? {
                  ...held,
                  task: { ...held.task, workItemReservation: current.workItemReservation },
                }
              : held,
          );
        }
        if (live.current.busy) {
          live.current.pending = Math.max(live.current.pending, current.version);
          return;
        }
        if (isNewer(live.current.version, current.version)) {
          changedElsewhere(
            freshestReservation ? current : { ...current, workItemReservation: undefined },
          );
        }
      },
      (failure: unknown) => {
        if (failure instanceof ApiFailure && failure.status === 404) {
          setDeleted(true);
          setMessage(t("taskPage.status.deleted"));
        }
      },
    );
  }

  useProjectEventListener({
    onEvent: (event) => {
      if (data === null) return;
      const own = event.entityId === data.task.id;
      const ofSubtask =
        event.type.startsWith("task.") &&
        data.task.subtaskList.some((subtask) => subtask.id === event.entityId);
      if (ofSubtask && !deleted) {
        refreshSubtasks();
        return;
      }
      switch (event.type) {
        case "task.updated":
        case "task.moved":
          if (
            own &&
            !deleted &&
            event.type === "task.updated" &&
            event.version === live.current.version
          ) {
            refreshSubtasks();
            return;
          }
          if (!own || deleted || !isNewer(live.current.version, event.version)) return;
          if (live.current.busy) {
            live.current.pending = Math.max(live.current.pending, event.version);
          } else {
            refresh();
          }
          return;
        case "task.deleted":
          if (!own) return;
          setDeleted(true);
          setMessage(t("taskPage.status.deleted"));
          return;
        case "task.restored":
          if (!own) return;
          load().then(
            (loaded) => {
              setDeleted(false);
              setSaveVersion(null);
              show(loaded);
            },
            () => undefined,
          );
          return;
        case "column.changed":
          callApi(listColumnsContract, { params: { projectId: project.key } }).then(
            (columns) => {
              setData((current) =>
                current === null ? current : { ...current, columns: columns.items },
              );
            },
            () => undefined,
          );
          return;
        case "label.changed":
          // Names and colours: the picker's list, and the task's own labels (WS-108).
          if (canWriteTasks) void reloadLabels().catch(() => undefined);
          if (!deleted) refreshLabelsOfTask();
          return;
        case "epic.changed":
          if (!canWriteTasks) return;
          everyPage(listEpicsContract, { params: { projectId: project.key } }).then(
            (epics) => {
              setData((current) => (current === null ? current : { ...current, epics }));
            },
            () => undefined,
          );
          return;
        case "sprint.changed":
          // The task's own sprint for every person, the options only for someone who edits
          // (WT-34 decision 4); each read keeps only its newest answer (WS-241 section 4).
          if (!deleted) refreshSprintOfTask();
          if (readsSprints) refreshSprints();
          return;
        default:
          return;
      }
    },
    onReconnect: () => {
      if (data !== null && !deleted) refresh();
    },
  });

  async function move(task: Task, columnId: string | null, columns: readonly Column[]) {
    setWriting(true);
    try {
      const moved = await callApi(moveTaskContract, {
        params: { taskId: task.key },
        body: { columnId, version: task.version },
      });
      const name = columns.find((column) => column.id === columnId)?.name;
      let text: string;
      if (columnId === null) text = t("taskPage.status.movedToBacklog");
      else if (name === undefined) text = t("taskPage.status.movedToColumn");
      else text = t("taskPage.status.movedTo", { name });
      saved(moved, text);
    } catch (failure) {
      const current = conflictCurrent(moveTaskContract, failure);
      if (current === null) failed(failure, "taskPage.failed.move");
      else conflict(current);
    } finally {
      setWriting(false);
    }
  }

  /**
   * Puts the task in a sprint, or in none (WS-143 section 2). The answer may have a new
   * column or none, which the page then shows, as after a move.
   */
  async function changeSprint(task: Task, sprintId: string | null) {
    setWriting(true);
    try {
      const answer = await callApi(updateTaskContract, {
        params: { taskId: task.key },
        body: { sprintId, version: task.version },
      });
      saved(
        answer,
        answer.sprint === null
          ? t("taskPage.status.outOfSprint")
          : t("taskPage.status.movedTo", { name: answer.sprint.name }),
      );
    } catch (failure) {
      const current = conflictCurrent(updateTaskContract, failure);
      if (current === null) failed(failure, "taskPage.failed.sprint");
      else conflict(current);
    } finally {
      setWriting(false);
    }
  }

  async function remove(task: Task) {
    setWriting(true);
    try {
      await callApi(deleteTaskContract, { params: { taskId: task.key } });
      announceTaskDeleted(task.id);
      if (mode === "dialog") router.back();
      else router.push(`/projects/${project.key}`);
    } catch (failure) {
      failed(failure, "taskPage.delete.failed", { key: task.key });
    } finally {
      setWriting(false);
    }
  }

  const status = (
    <p role="status" aria-label={t("taskPage.messages")} className="min-h-5 text-sm">
      {message}
    </p>
  );

  if (phase === "loading") {
    return (
      <div className="grid gap-2">
        <p className="text-sm text-muted-foreground">{t("taskPage.loading")}</p>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (phase === "missing") {
    return <p className="text-sm">{t("taskPage.missing")}</p>;
  }
  if (phase === "error" || data === null) {
    return (
      <div className="flex items-center gap-2">
        <p role="alert" className="text-sm text-destructive">
          {t("taskPage.loadFailed")}
        </p>
        <Button variant="outline" size="sm" onClick={retry}>
          {t("taskPage.retry")}
        </Button>
      </div>
    );
  }

  const { task } = data;
  const deletable = !archived && (canDeleteAny || (canDeleteOwn && task.reporter.id === accountId));

  return (
    <article className="@container grid min-w-0 gap-5">
      <header className="grid min-w-0 gap-1 pr-8">
        <span className="font-mono text-xs text-muted-foreground">{task.key}</span>
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <h2 className="min-w-0 text-xl font-semibold break-words">{task.title}</h2>
          {deletable && (
            <TaskMenu
              taskKey={task.key}
              disabled={busy}
              onDelete={() => {
                void remove(task);
              }}
            />
          )}
        </div>
        {!deleted && task.workItemReservation && (
          <ReservationHolder
            key={`${task.workItemReservation.accountId}:${task.workItemReservation.expiresAt}`}
            holder={task.workItemReservation}
          />
        )}
        {archived && <p className="text-sm text-muted-foreground">{t("taskPage.archived")}</p>}
      </header>
      {status}
      <DetailsSection
        task={task}
        columns={data.columns}
        teams={data.teams}
        epics={data.epics}
        labels={data.labels}
        projectKey={project.key}
        canWriteLabels={canWriteLabels}
        onLabelCreated={addLabel}
        reloadLabels={reloadLabels}
        editable={editable}
        busy={busy}
        conflicts={conflicts}
        onSaved={saved}
        onConflict={conflict}
        onFailure={failed}
        onMove={(columnId) => void move(task, columnId, data.columns)}
        sprintsEnabled={project.sprintsEnabled}
        sprints={data.sprints}
        onSprint={(sprintId) => void changeSprint(task, sprintId)}
        setBusy={setWriting}
        saveVersion={saveVersion}
        onDirtyChange={setDirty}
        rest={
          <>
            <SubtasksSection
              task={task}
              columns={data.columns}
              projectKey={project.key}
              editable={editable}
              onCreated={() => {
                setMessage(t("taskPage.status.subtaskAdded"));
                refreshSubtasks();
              }}
              onArchived={() => {
                setMessage(t("problems.project_archived"));
                callApi(getProjectContract, { params: { projectId: project.key } }).then(
                  setProject,
                  () => undefined,
                );
              }}
            />
            <LinksSection
              task={task}
              editable={editable}
              busy={busy}
              setBusy={setWriting}
              onLinked={linked}
              onRemoved={linkRemoved}
              onFailure={failed}
            />
            <BugSection key={task.id} task={task} reports={data.reports} />
            <AttachmentsSection
              key={`attachments:${task.id}`}
              taskId={task.id}
              editable={editable}
              onChanged={() => {
                setAttachmentRevision((revision) => revision + 1);
              }}
            />
            <ActivitySection
              attachmentRevision={attachmentRevision}
              taskKey={task.key}
              taskId={task.id}
              initial={data.activity}
              canComment={canComment && !archived && !deleted}
              busy={busy}
              setBusy={setWriting}
              onAdded={() => {
                setMessage(t("taskPage.status.commentAdded"));
              }}
              onFailure={failed}
            />
          </>
        }
      />
    </article>
  );
}

/**
 * The task's own menu (WS-250 section 3): "Delete task", which asks first. The focus goes back
 * to the menu's button, since the item that opened the question is gone by then.
 */
function TaskMenu({
  taskKey,
  disabled,
  onDelete,
}: Readonly<{ taskKey: string; disabled: boolean; onDelete: () => void }>) {
  const { t } = useInterfaceLanguage();
  const [asking, setAsking] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={t("board.menu.actions", { key: taskKey })}
          >
            <EllipsisIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              setAsking(true);
            }}
          >
            {t("taskPage.delete.button")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{t("taskPage.delete.title", { key: taskKey })}</AlertDialogTitle>
            <AlertDialogDescription>{t("taskPage.delete.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("taskPage.delete.cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={onDelete}>
              {t("taskPage.delete.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
