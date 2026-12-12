"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useProjectEventListener } from "@/components/projects/project-events";
import { everyPage } from "@/lib/api-client";
import { listBacklogContract, listTasksContract } from "@/lib/schemas/tasks";

import { filterParams, isEmpty, type TaskFilter, writeFilter } from "./task-filter";

/** At most one read of the matching tasks a second, after events (WT-08 question 4). */
export const REFRESH_MS = 1_000;

/** Where a filter applies: the board or the backlog. */
export type Place = "board" | "backlog";

/** The ids of every task the filtered list returns, every page. */
async function matchingIds(
  projectKey: string,
  place: Place,
  filter: TaskFilter,
): Promise<Set<string>> {
  const input = { params: { projectId: projectKey }, query: filterParams(filter) };
  const tasks = await (place === "board"
    ? everyPage(listTasksContract, input)
    : everyPage(listBacklogContract, input));
  return new Set(tasks.map((task) => task.id));
}

export type Matching = "all" | "loading" | "failed" | ReadonlySet<string>;

/**
 * The tasks a filtered page keeps: none while the filter is read or failed (WS-236), else
 * the matching ids. Not for "all", which keeps every task.
 */
export function keptIds(matching: Exclude<Matching, "all">): ReadonlySet<string> {
  return typeof matching === "string" ? new Set<string>() : matching;
}

/** What a read is for: the project, the place and the filter (WS-236 approach, item 1). */
function readKey(projectKey: string, place: Place, filter: TaskFilter): string {
  return `${projectKey} ${place} ${writeFilter(filter)}`;
}

/**
 * Which tasks of a board or a backlog the filter keeps (WS-120 section 4): "all" with no
 * filter; otherwise the ids the filtered list returns, read again after a task or label
 * event at most once a second, and after a reconnect. Only the latest answer is applied, and
 * only for the filter it was read for: until then it is "loading". A failed read is "failed"
 * until a read succeeds; `retry` reads again at once (WS-236).
 */
export function useTaskFilter({
  projectKey,
  place,
  filter,
}: {
  projectKey: string;
  place: Place;
  filter: TaskFilter;
}): { matching: Matching; retry: () => void } {
  const key = readKey(projectKey, place, filter);
  const empty = isEmpty(filter);
  const [answer, setAnswer] = useState<{
    key: string;
    result: ReadonlySet<string> | "failed";
  } | null>(null);
  const state = useRef({
    generation: 0,
    lastRead: 0,
    timer: null as ReturnType<typeof setTimeout> | null,
  });
  const latest = useRef({ projectKey, place, filter, empty });
  // Declared before the read below, so it runs first after a render.
  useEffect(() => {
    latest.current = { projectKey, place, filter, empty };
  });

  const read = useRef(() => {
    const { projectKey: project, place: where, filter: current, empty: none } = latest.current;
    const generation = ++state.current.generation;
    if (none) return;
    state.current.lastRead = Date.now();
    const asked = readKey(project, where, current);
    matchingIds(project, where, current).then(
      (ids) => {
        if (generation === state.current.generation) setAnswer({ key: asked, result: ids });
      },
      () => {
        if (generation === state.current.generation) {
          setAnswer({ key: asked, result: "failed" });
        }
      },
    );
  });

  /** Reads at once, in place of any read waiting for its turn. */
  const readNow = useRef(() => {
    if (state.current.timer !== null) clearTimeout(state.current.timer);
    state.current.timer = null;
    read.current();
  });

  // A new filter, project or place is read at once.
  useEffect(() => {
    readNow.current();
  }, [key]);

  useEffect(
    () => () => {
      if (state.current.timer !== null) clearTimeout(state.current.timer);
    },
    [],
  );

  function soon() {
    if (latest.current.empty || state.current.timer !== null) return;
    const wait = Math.max(0, state.current.lastRead + REFRESH_MS - Date.now());
    state.current.timer = setTimeout(() => {
      state.current.timer = null;
      read.current();
    }, wait);
  }

  useProjectEventListener({
    onEvent: (event) => {
      if (event.type.startsWith("task.") || event.type === "label.changed") soon();
    },
    onReconnect: () => {
      soon();
    },
  });

  const retry = useCallback(() => {
    readNow.current();
  }, []);
  if (empty) return { matching: "all", retry };
  // An answer for another filter is never shown under this one (WT-33 decision 1).
  if (answer?.key !== key) return { matching: "loading", retry };
  return { matching: answer.result, retry };
}
