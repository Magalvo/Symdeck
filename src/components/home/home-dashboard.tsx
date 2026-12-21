"use client";

import { CircleCheckIcon, FolderKanbanIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { AccountAvatar } from "@/components/account-avatar";
import { taskHref } from "@/components/board/task-card";
import { EmptyState } from "@/components/empty-state";
import {
  filterParams,
  type TaskFilter,
  writeFilter,
  writeSort,
} from "@/components/filters/task-filter";
import { HomeCount } from "@/components/home/home-count";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";
import { dayBefore, isOverdue } from "@/components/task/due-date";
import { DueDateText } from "@/components/task/task-meta";
import { Button } from "@/components/ui/button";
import { useToday } from "@/hooks/use-today";
import { everyPage } from "@/lib/api-client";
import { listProjectsContract, type Project } from "@/lib/schemas/projects";
import { listAllTasksContract, type TaskListItem, type TaskSort } from "@/lib/schemas/tasks";

// The home page (WS-173). Each of the three counts is a HomeCount, which rises to its number
// once (canonical doc 0008, WS-170); the words beside it stay still.

const PREVIEW = 5;

const OPEN_FILTER: TaskFilter = { assigneeAccountId: ["me"], done: ["false"] };
const UNPICKED_FILTER: TaskFilter = {
  type: ["bug"],
  done: ["false"],
  assigneeAccountId: ["none"],
  reporterKind: ["agent"],
};

type Phase = "loading" | "ready" | "error";

/** A task section's sentences live under `home.<area>.*` (WS-181). */
type TaskArea = "open" | "overdue" | "bugs";

/** The list view's own link for a filter and an order (WS-130). */
function taskListHref(filter: TaskFilter, sort: TaskSort): Route {
  const query = [writeFilter(filter), writeSort(sort)].filter((part) => part !== "").join("&");
  return query === "" ? "/tasks" : `/tasks?${query}`;
}

function useTasks(
  sort: TaskSort,
  filter: TaskFilter | null,
): { phase: Phase; items: TaskListItem[]; retry: () => void } {
  const [phase, setPhase] = useState<Phase>("loading");
  const [items, setItems] = useState<TaskListItem[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (filter === null) return;
    let cancelled = false;
    everyPage(listAllTasksContract, { query: { sort, ...filterParams(filter) } }).then(
      (next) => {
        if (cancelled) return;
        setItems(next);
        setPhase("ready");
      },
      () => {
        if (!cancelled) setPhase("error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, filter, sort]);

  return {
    phase: filter === null ? "loading" : phase,
    items,
    retry: () => {
      setPhase("loading");
      setAttempt((value) => value + 1);
    },
  };
}

function useProjects(): { phase: Phase; items: Project[]; retry: () => void } {
  const [phase, setPhase] = useState<Phase>("loading");
  const [items, setItems] = useState<Project[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    everyPage(listProjectsContract).then(
      (next) => {
        if (cancelled) return;
        setItems(next);
        setPhase("ready");
      },
      () => {
        if (!cancelled) setPhase("error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return {
    phase,
    items,
    retry: () => {
      setPhase("loading");
      setAttempt((value) => value + 1);
    },
  };
}

const LINK = "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring hover:underline";

function Count({ value, words }: Readonly<{ value: number; words: string }>) {
  return (
    <p className="text-sm text-muted-foreground">
      <span className="text-2xl font-semibold text-foreground tabular-nums">
        <HomeCount value={value} />
      </span>{" "}
      {words}
    </p>
  );
}

function TaskRows({
  items,
  today,
}: Readonly<{ items: readonly TaskListItem[]; today: string | null }>) {
  return (
    <ul className="grid gap-2">
      {items.slice(0, PREVIEW).map((task) => (
        <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Link href={taskHref(task.key)} className={`font-mono text-xs ${LINK}`}>
            {task.key}
          </Link>
          <span className="min-w-0 flex-1 break-words">{task.title}</span>
          <span className="text-muted-foreground">{task.project.name}</span>
          <span className="inline-flex items-center gap-1">
            <AccountAvatar accountId={task.reporter.id} name={task.reporter.name} />
            <span>{task.reporter.name}</span>
          </span>
          <DueDateText
            dueDate={task.dueDate}
            overdue={isOverdue(task.dueDate, task.column?.category === "done", today)}
          />
        </li>
      ))}
    </ul>
  );
}

function TaskSection({
  area,
  headingId,
  href,
  phase,
  items,
  today,
  onRetry,
}: Readonly<{
  area: TaskArea;
  headingId: string;
  href: Route | null;
  phase: Phase;
  items: readonly TaskListItem[];
  today: string | null;
  onRetry: () => void;
}>) {
  const { t } = useInterfaceLanguage();
  const title = t(`home.${area}.title`);
  return (
    <section aria-labelledby={headingId} className="grid gap-3">
      <h2 id={headingId} className="text-lg font-semibold tracking-tight">
        {href === null ? (
          title
        ) : (
          <Link href={href} className={LINK}>
            {title}
          </Link>
        )}
      </h2>
      {phase === "loading" && (
        <p className="text-sm text-muted-foreground">{t(`home.${area}.loading`)}</p>
      )}
      {phase === "error" && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {t(`home.${area}.error`)}
          </p>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t("home.retry")}
          </Button>
        </div>
      )}
      {phase === "ready" && (
        <>
          <Count value={items.length} words={t(`home.${area}.count`, { count: items.length })} />
          {items.length === 0 ? (
            <EmptyState icon={CircleCheckIcon}>{t(`home.${area}.empty`)}</EmptyState>
          ) : (
            <TaskRows items={items} today={today} />
          )}
        </>
      )}
    </section>
  );
}

/** Active projects, newest created first, then by key (WS-173). */
function recentProjects(projects: readonly Project[]): Project[] {
  return [...projects]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.key.localeCompare(b.key))
    .slice(0, PREVIEW);
}

/** The signed-in person's home: their work, unpicked agent bugs, and recent projects. */
export function HomeDashboard() {
  const { t } = useInterfaceLanguage();
  const today = useToday();
  const overdueFilter = useMemo(
    () => (today === null ? null : { ...OPEN_FILTER, dueTo: [dayBefore(today)] }),
    [today],
  );
  const open = useTasks("-updated", OPEN_FILTER);
  const overdue = useTasks("dueDate", overdueFilter);
  const bugs = useTasks("-created", UNPICKED_FILTER);
  const projects = useProjects();

  return (
    <Page kind="list" className="gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">{t("home.title")}</h1>
      <TaskSection
        area="open"
        headingId="open-tasks"
        href={taskListHref(OPEN_FILTER, "-updated")}
        phase={open.phase}
        items={open.items}
        today={today}
        onRetry={open.retry}
      />
      <TaskSection
        area="overdue"
        headingId="overdue"
        href={overdueFilter === null ? null : taskListHref(overdueFilter, "dueDate")}
        phase={overdue.phase}
        items={overdue.items}
        today={today}
        onRetry={overdue.retry}
      />
      <TaskSection
        area="bugs"
        headingId="unpicked-bugs"
        href={taskListHref(UNPICKED_FILTER, "-created")}
        phase={bugs.phase}
        items={bugs.items}
        today={today}
        onRetry={bugs.retry}
      />
      <section aria-labelledby="recent-projects" className="grid gap-3">
        <h2 id="recent-projects" className="text-lg font-semibold tracking-tight">
          <Link href="/projects" className={LINK}>
            {t("home.projects.title")}
          </Link>
        </h2>
        {projects.phase === "loading" && (
          <p className="text-sm text-muted-foreground">{t("home.projects.loading")}</p>
        )}
        {projects.phase === "error" && (
          <div className="flex items-center gap-2">
            <p role="alert" className="text-sm text-destructive">
              {t("home.projects.error")}
            </p>
            <Button variant="outline" size="sm" onClick={projects.retry}>
              {t("home.retry")}
            </Button>
          </div>
        )}
        {projects.phase === "ready" && projects.items.length === 0 && (
          <EmptyState icon={FolderKanbanIcon}>{t("home.projects.empty")}</EmptyState>
        )}
        {projects.phase === "ready" && projects.items.length > 0 && (
          <ul className="grid gap-2">
            {recentProjects(projects.items).map((project) => (
              <li key={project.id}>
                <Link href={`/projects/${project.key}` as Route} className={LINK}>
                  {project.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Page>
  );
}
