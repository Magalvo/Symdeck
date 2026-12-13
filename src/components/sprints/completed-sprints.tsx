"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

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

  /**
   * Reads every page of the completed sprints, showing only the newest read's answer (WS-242
   * section 1). A loud read (opening, Retry) shows the loading sentence and its failure; a
   * quiet one (after an event or a reconnect) keeps what is shown until its answer.
   */
  async function load(loud: boolean) {
    const isNewest = reads.start();
    if (loud) setState("loading");
    try {
      const loaded = await everyPage(listSprintsContract, {
        params: { projectId: projectKey },
        query: { state: "completed" },
      });
      if (!isNewest()) return;
      setSprints(loaded);
      setState("ready");
    } catch {
      // A quiet read that failed leaves what is shown, unless nothing is yet.
      if (isNewest()) setState((current) => (loud || current === "loading" ? "error" : current));
    }
  }

  function close() {
    reads.invalidate();
    setState("closed");
  }

  // While open, a sprint change (a completion among them) or a reconnect reads it again
  // (WT-34 decision 5, doc 0002 section 4); a closed panel reads nothing.
  useProjectEventListener({
    onEvent: (event) => {
      if (open && event.type === "sprint.changed") void load(false);
    },
    onReconnect: () => {
      if (open) void load(false);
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
            else void load(true);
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
            <Button variant="outline" size="sm" onClick={() => void load(true)}>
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
