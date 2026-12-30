"use client";

import { Trash2Icon } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { callApi } from "@/lib/api-client";
import { formatTimestamp } from "@/lib/i18n";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import { listColumnsContract } from "@/lib/schemas/columns";
import {
  listTasksContract,
  restoreTaskContract,
  type Task,
  type TaskPage,
  type TaskSummary,
} from "@/lib/schemas/tasks";

import { useProjectEventListener } from "./project-events";
import { useProject } from "./project-frame";

const PAGE_SIZE = 50;

function listDeletedTasks(projectKey: string, cursor?: string): Promise<TaskPage> {
  return callApi(listTasksContract, {
    params: { projectId: projectKey },
    query: { limit: PAGE_SIZE, cursor, deleted: "true" },
  });
}

/** Where a restored task is now: the backlog, a column by its stored name, or its column. */
type Place = { in: "backlog" } | { in: "column"; name: string } | { in: "itsColumn" };

/**
 * Where a restored task is now. The answer has only the column's id, so the columns are
 * read; the restore worked, so a read that fails is no error (WS-147 section 4).
 */
async function placeOf(projectKey: string, { columnId }: Task): Promise<Place> {
  if (columnId === null) return { in: "backlog" };
  try {
    const { items } = await callApi(listColumnsContract, { params: { projectId: projectKey } });
    const name = items.find((column) => column.id === columnId)?.name;
    return name === undefined ? { in: "itsColumn" } : { in: "column", name };
  } catch {
    return { in: "itsColumn" };
  }
}

/** Deleted tasks of the project, each of which can be restored (WS-036 section 5). */
export function DeletedTasksSection({
  announce,
  readOnly,
}: Readonly<{ announce: (message: string) => void; readOnly: boolean }>) {
  const id = useId();
  const { language, t } = useInterfaceLanguage();
  const { project } = useProject();
  const projectKey = project.key;
  const [tasks, setTasks] = useState<TaskSummary[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [failedToLoad, setFailedToLoad] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listDeletedTasks(projectKey).then(
      (page) => {
        if (cancelled) return;
        setTasks(page.items);
        setNextCursor(page.nextCursor);
      },
      () => {
        if (!cancelled) setFailedToLoad(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [projectKey]);

  /**
   * Reads the list again from the start, as many as are shown (WS-049 section 5): a task
   * deleted or restored elsewhere, or a reconnect.
   */
  async function reloadShown() {
    const count = tasks?.length ?? 0;
    const read: TaskSummary[] = [];
    let next: string | null = null;
    try {
      do {
        const page = await listDeletedTasks(projectKey, next ?? undefined);
        read.push(...page.items);
        next = page.nextCursor;
      } while (next !== null && read.length < count);
      setTasks(read);
      setNextCursor(next);
      setFailedToLoad(false);
    } catch {
      // The list shown stays; the next event or reconnect tries again.
    }
  }

  useProjectEventListener({
    onEvent: (event) => {
      if (event.type === "task.deleted" || event.type === "task.restored") void reloadShown();
    },
    onReconnect: () => void reloadShown(),
  });

  async function loadMore() {
    if (nextCursor === null) return;
    setLoadingMore(true);
    try {
      const page = await listDeletedTasks(projectKey, nextCursor);
      setTasks((current) => [...(current ?? []), ...page.items]);
      setNextCursor(page.nextCursor);
    } catch {
      announce(t("projects.settings.deleted.loadMoreFailed"));
    } finally {
      setLoadingMore(false);
    }
  }

  async function restore(task: TaskSummary) {
    try {
      const restored = await callApi(restoreTaskContract, { params: { taskId: task.id } });
      setTasks((current) => (current ?? []).filter((other) => other.id !== task.id));
      const place = await placeOf(projectKey, restored);
      const restoredTo =
        place.in === "backlog"
          ? t("projects.settings.deleted.restoredToBacklog", { key: task.key })
          : place.in === "column"
            ? t("projects.settings.deleted.restoredToColumn", { key: task.key, column: place.name })
            : t("projects.settings.deleted.restoredToItsColumn", { key: task.key });
      const detached = task.parent !== null && restored.parent === null;
      announce(
        detached ? `${restoredTo} ${t("projects.settings.deleted.noLongerSubtask")}` : restoredTo,
      );
    } catch (failure) {
      announce(
        problemSentence(failure, t, {
          fallback: "projects.settings.deleted.restoreFailed",
          values: { key: task.key },
        }),
      );
    }
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="grid gap-4">
      <h2 id={`${id}-heading`} className="text-lg font-semibold">
        {t("projects.settings.deleted.title")}
      </h2>
      {failedToLoad && (
        <p role="alert" className="text-sm text-destructive">
          {t("projects.settings.deleted.loadFailed")}
        </p>
      )}
      {tasks === null && !failedToLoad && (
        <p className="text-sm text-muted-foreground">{t("projects.settings.deleted.loading")}</p>
      )}
      {tasks?.length === 0 && (
        <EmptyState icon={Trash2Icon}>{t("projects.settings.deleted.empty")}</EmptyState>
      )}
      {tasks !== null && tasks.length > 0 && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">{t("projects.settings.deleted.task")}</TableHead>
                <TableHead>{t("projects.settings.deleted.taskTitle")}</TableHead>
                <TableHead>{t("projects.settings.deleted.at")}</TableHead>
                <TableHead className="w-24 text-right">{t("projects.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tasks.map((task) => (
                <TableRow key={task.id}>
                  <TableCell className="font-mono text-xs">{task.key}</TableCell>
                  <TableCell className="max-w-0 truncate">{task.title}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {task.deletedAt === null ? "" : formatTimestamp(language, task.deletedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t("projects.settings.deleted.restoreTask", { key: task.key })}
                      disabled={readOnly}
                      onClick={() => void restore(task)}
                    >
                      {t("projects.settings.deleted.restore")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {nextCursor !== null && (
            <div>
              <Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()}>
                {t("projects.loadMore")}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
