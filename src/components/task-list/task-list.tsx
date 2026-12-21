"use client";

import { ListTodoIcon, RefreshCwIcon, SearchXIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import {
  filterParams,
  isEmpty,
  LIST_KEYS,
  PROJECT_LIST_KEYS,
  type TaskFilter,
} from "@/components/filters/task-filter";
import { TaskFilterBar } from "@/components/filters/task-filter-bar";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePagedList } from "@/hooks/use-paged-list";
import { useToday } from "@/hooks/use-today";
import { ApiFailure, callApi, everyPage } from "@/lib/api-client";
import type { MessageKey, T } from "@/lib/i18n";
import { problemSentenceKey } from "@/lib/i18n/problem-sentence";
import { listProjectsContract } from "@/lib/schemas/projects";
import {
  listAllTasksContract,
  type TaskListItem,
  type TaskListItemPage,
  type TaskSort,
} from "@/lib/schemas/tasks";

import { TaskListTable } from "./task-list-table";
import { useUrlTaskList } from "./use-url-task-list";

type Phase = "loading" | "ready" | "error";

/** How many rows a page of the list holds. */
const LIST_PAGE_SIZE = 50;

/** One page of the list across projects (WS-118, WS-130 section 5): the order, the filter. */
function listTaskItems(
  sort: TaskSort,
  filter: TaskFilter,
  cursor?: string,
): Promise<TaskListItemPage> {
  return callApi(listAllTasksContract, {
    query: { limit: LIST_PAGE_SIZE, sort, ...filterParams(filter), cursor },
  });
}

interface ProjectOption {
  value: string;
  label: string;
  id: string;
}

/** A failed read: the refused fields of a `400`, or the sentence of any other failure. */
type Failure = { fields: string } | { key: MessageKey };

/**
 * What a failed read keeps: the refused fields, named as the API's parameters, or the key of
 * its Problem sentence (WS-239). Not the sentence, so it follows a switch of language.
 */
function failureOf(error: unknown): Failure {
  if (error instanceof ApiFailure && error.status === 400 && error.errors.length > 0) {
    return { fields: [...new Set(error.errors.map((field) => field.path))].join(", ") };
  }
  return { key: problemSentenceKey(error, { fallback: "taskList.failed" }) };
}

/** What a failed read says, in the page's language. */
function failureText(t: T, failure: Failure): string {
  return "key" in failure ? t(failure.key) : t("taskList.invalid", failure);
}

function statusText(t: T, count: number, more: boolean): string {
  return t(more ? "taskList.showingMore" : "taskList.showing", { count });
}

/** The one project a filter names, by key, when it names exactly one. */
function oneProjectKey(filter: TaskFilter, projects: readonly ProjectOption[]): string | null {
  const named = filter.projectId ?? [];
  if (named.length !== 1) return null;
  const [value = ""] = named;
  return projects.find((project) => project.id === value)?.value ?? value;
}

function uniquePeople(items: readonly TaskListItem[]): { id: string; name: string }[] {
  const people = new Map<string, string>();
  for (const item of items) {
    if (item.assignee !== null) people.set(item.assignee.id, item.assignee.name);
  }
  return [...people].map(([id, name]) => ({ id, name }));
}

/**
 * The list view (WS-130 section 4): the tasks of every project the viewer may read, filtered
 * and sorted as the URL says, 50 at a time. Not live: it reads again when the filter or the
 * order changes, and on Refresh (WT-08 question 5).
 *
 * With `projectKey`, the list of that one project inside its pages (WS-201 section 2): every
 * read names the project, the bar has no Project menu, and a `projectId` in the URL is
 * ignored. The project's header is the page's heading, so the list adds none.
 */
export function TaskList({ projectKey }: Readonly<{ projectKey?: string }> = {}) {
  const { t } = useInterfaceLanguage();
  const {
    filter: shownFilter,
    sort,
    ignored,
    setFilter,
    setSort,
  } = useUrlTaskList(projectKey === undefined ? LIST_KEYS : PROJECT_LIST_KEYS);
  // What the API is asked for: the page's own project, when it has one.
  const filter = useMemo(
    () => (projectKey === undefined ? shownFilter : { ...shownFilter, projectId: [projectKey] }),
    [shownFilter, projectKey],
  );
  const list = usePagedList<TaskListItem>();
  const { items, nextCursor, loadingMore, show, invalidate } = list;
  const [phase, setPhase] = useState<Phase>("loading");
  // Read only in the "error" phase, which every failure sets together with it.
  const [failure, setFailure] = useState<Failure>({ key: "taskList.failed" });
  const [moreFailed, setMoreFailed] = useState<MessageKey | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const today = useToday();
  // Only the latest read is applied: a slower answer for an old order or filter is dropped.
  const latest = useRef(0);

  const read = useCallback(
    (readFilter: TaskFilter, readSort: TaskSort) => {
      latest.current += 1;
      const id = latest.current;
      invalidate();
      listTaskItems(readSort, readFilter).then(
        (page) => {
          if (id !== latest.current) return;
          show(page);
          setNow(new Date());
          setPhase("ready");
        },
        (error: unknown) => {
          if (id !== latest.current) return;
          setFailure(failureOf(error));
          setPhase("error");
        },
      );
    },
    [invalidate, show],
  );

  useEffect(() => {
    read(filter, sort);
  }, [read, filter, sort]);

  useEffect(
    () => () => {
      // Answers that arrive after the page closed are dropped.
      latest.current += 1;
    },
    [],
  );

  useEffect(() => {
    // The Project menu's choices: one project's list has no such menu.
    if (projectKey !== undefined) return;
    let cancelled = false;
    everyPage(listProjectsContract).then(
      (list) => {
        if (cancelled) return;
        setProjects(
          list.map((project) => ({ value: project.key, label: project.name, id: project.id })),
        );
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [projectKey]);

  async function loadMore() {
    setMoreFailed(null);
    try {
      await list.loadMore((cursor) => listTaskItems(sort, filter, cursor));
    } catch (failure) {
      setMoreFailed(problemSentenceKey(failure, { fallback: "taskList.moreFailed" }));
    }
  }

  function retry() {
    setPhase("loading");
    setMoreFailed(null);
    read(filter, sort);
  }

  const empty = phase === "ready" && items.length === 0;
  return (
    <Page kind="list" className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {projectKey === undefined && (
          <h1 className="text-2xl font-semibold tracking-tight">{t("taskList.title")}</h1>
        )}
        <Button
          className={projectKey === undefined ? undefined : "ml-auto"}
          variant="outline"
          size="sm"
          onClick={() => {
            setMoreFailed(null);
            read(filter, sort);
          }}
        >
          <RefreshCwIcon aria-hidden="true" />
          {t("taskList.refresh")}
        </Button>
      </div>

      <TaskFilterBar
        filter={shownFilter}
        onChange={setFilter}
        projectKey={projectKey ?? oneProjectKey(shownFilter, projects)}
        {...(projectKey === undefined ? { projects } : {})}
        sprints
        people={uniquePeople(items)}
        ignored={ignored}
        clearable={!empty}
      />

      <p
        role="status"
        aria-label={t("taskList.status")}
        className="min-h-5 text-sm text-muted-foreground"
      >
        {phase === "ready" && items.length > 0
          ? statusText(t, items.length, nextCursor !== null)
          : ""}
      </p>

      {phase === "loading" && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t("taskList.loading")}</p>
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}

      {phase === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <p>{failureText(t, failure)}</p>
          <Button variant="outline" size="sm" onClick={retry}>
            {t("taskList.retry")}
          </Button>
        </div>
      )}

      {empty && (
        <section aria-label={t("taskList.none")}>
          {isEmpty(shownFilter) ? (
            <EmptyState icon={ListTodoIcon}>{t("taskList.empty")}</EmptyState>
          ) : (
            <EmptyState
              icon={SearchXIcon}
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setFilter({});
                  }}
                >
                  {t("taskList.clear")}
                </Button>
              }
            >
              {t("taskList.noMatch")}
            </EmptyState>
          )}
        </section>
      )}

      {phase === "ready" && items.length > 0 && (
        <>
          <TaskListTable items={items} sort={sort} onSort={setSort} today={today} now={now} />
          {nextCursor !== null && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore ? t("taskList.loadingMore") : t("taskList.loadMore")}
              </Button>
              {moreFailed !== null && (
                <p role="alert" className="text-sm text-destructive">
                  {t(moreFailed)}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </Page>
  );
}
