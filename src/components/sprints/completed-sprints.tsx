"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";

import { useInterfaceLanguage } from "@/components/interface-language";
import { useProjectEventListener } from "@/components/projects/project-events";
import { Button } from "@/components/ui/button";
import { useNewestRead } from "@/hooks/use-newest-read";
import { everyPage } from "@/lib/api-client";
import { listSprintsContract, type Sprint } from "@/lib/schemas/sprints";
import { cn } from "@/lib/utils";

import { SprintDates } from "./sprint-header";
import { SprintProgress } from "./sprint-progress";

type State = "closed" | "loading" | "error" | "ready";

/**
 * The completed sprints (WS-144 section 4): a disclosure, closed at first, that reads every
 * page of them when it opens. Each shows its dates and frozen progress, and links to the
 * list view filtered by it (WT-10 question 9). Closed, it ignores any read it began; open, it
 * reads again on a sprint change or a reconnect (WS-242).
 */
export function CompletedSprints({ projectKey }: Readonly<{ projectKey: string }>) {
  const { t } = useInterfaceLanguage();
  const id = useId();
  const [state, setState] = useState<State>("closed");
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const open = state !== "closed";
  const reads = useNewestRead();
  // Whether the panel is open now, for the event handlers: the latest render's `open` may
  // not be committed yet when an event arrives right after a close.
  const isOpen = useRef(false);

  /**
   * Reads every page of the completed sprints, showing only the newest read's answer (WS-242
   * section 1). `failed` says what its failure shows.
   */
  async function read(failed: (current: State) => State) {
    const isNewest = reads.start();
    try {
      const loaded = await everyPage(listSprintsContract, {
        params: { projectId: projectKey },
        query: { state: "completed" },
      });
      if (!isNewest()) return;
      setSprints(loaded);
      setState("ready");
    } catch {
      if (isNewest()) setState(failed);
    }
  }

  /** Opening or Retry: the loading sentence, then the list or the error. */
  function readLoudly() {
    isOpen.current = true;
    setState("loading");
    void read(() => "error");
  }

  /**
   * After an event or a reconnect: what is shown stays until the answer, and a failure
   * leaves it, unless only the loading sentence is shown (WS-242 deviation 1).
   */
  function readQuietly() {
    void read((current) => (current === "loading" ? "error" : current));
  }

  function close() {
    isOpen.current = false;
    reads.invalidate();
    setState("closed");
  }

  // While open, a sprint change (a completion among them) or a reconnect reads it again
  // (WT-34 decision 5, doc 0002 section 4); a closed panel reads nothing.
  useProjectEventListener({
    onEvent: (event) => {
      if (isOpen.current && event.type === "sprint.changed") readQuietly();
    },
    onReconnect: () => {
      if (isOpen.current) readQuietly();
    },
  });

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="grid w-full max-w-3xl gap-2 rounded-xl border p-2"
    >
      <h2 id={`${id}-heading`} className="font-medium">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={() => {
            if (open) close();
            else readLoudly();
          }}
          className="inline-flex items-center gap-1 rounded-md px-1 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronRightIcon
            aria-hidden="true"
            className={cn("size-4 transition-transform", open && "rotate-90")}
          />
          {t("sprints.completed.heading")}
        </button>
      </h2>
      <div id={`${id}-panel`} hidden={!open} className="px-1">
        {state === "loading" && (
          <p className="text-sm text-muted-foreground">{t("sprints.completed.loading")}</p>
        )}
        {state === "error" && (
          <div className="flex items-center gap-2">
            <p role="alert" className="text-sm text-destructive">
              {t("sprints.completed.loadFailed")}
            </p>
            <Button variant="outline" size="sm" onClick={readLoudly}>
              {t("board.retry")}
            </Button>
          </div>
        )}
        {state === "ready" &&
          (sprints.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("sprints.completed.none")}</p>
          ) : (
            <ul className="grid gap-3">
              {sprints.map((sprint) => (
                <li key={sprint.id} className="grid gap-1">
                  <Link
                    href={`/tasks?projectId=${projectKey}&sprintId=${sprint.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {sprint.name}
                  </Link>
                  <SprintDates sprint={sprint} />
                  <SprintProgress progress={sprint.progress} />
                </li>
              ))}
            </ul>
          ))}
      </div>
    </section>
  );
}
