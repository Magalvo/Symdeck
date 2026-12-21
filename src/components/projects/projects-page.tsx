"use client";

import { ArchiveIcon, FolderKanbanIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePagedList } from "@/hooks/use-paged-list";
import { callApi } from "@/lib/api-client";
import { listProjectsContract, type Project, type ProjectPage } from "@/lib/schemas/projects";
import { cn } from "@/lib/utils";

import { NewProjectDialog } from "./new-project-dialog";
import { PreviewImportDialog } from "./preview-import-dialog";

const PAGE_SIZE = 50;

function listProjects(archived: boolean, cursor?: string): Promise<ProjectPage> {
  return callApi(listProjectsContract, {
    query: { limit: PAGE_SIZE, ...(archived ? { archived: "true" } : {}), cursor },
  });
}

export type ProjectsView = "active" | "archived";

type Phase = "loading" | "error" | "ready";

const VIEWS = [
  { view: "active", labelKey: "projects.list.active", href: "/projects" },
  { view: "archived", labelKey: "projects.list.archived", href: "/projects?view=archived" },
] as const;

/** The projects list (WS-036): active ones, or archived ones on request. */
export function ProjectsPage({
  view,
  canManageProjects,
  canRecoverProjects = false,
}: Readonly<{ view: ProjectsView; canManageProjects: boolean; canRecoverProjects?: boolean }>) {
  const { t } = useInterfaceLanguage();
  const archived = view === "archived";
  const list = usePagedList<Project>();
  const { items: projects, nextCursor, loadingMore, show, invalidate } = list;
  const [phase, setPhase] = useState<Phase>("loading");
  const [message, setMessage] = useState("");

  function showFirstPage(page: ProjectPage) {
    show(page);
    setPhase("ready");
  }

  useEffect(() => {
    let cancelled = false;
    // A page still loading for the other view is dropped (WS-080).
    invalidate();
    listProjects(archived).then(
      (page) => {
        if (cancelled) return;
        show(page);
        setPhase("ready");
      },
      () => {
        if (!cancelled) setPhase("error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [archived, show, invalidate]);

  function retry() {
    setPhase("loading");
    listProjects(archived).then(showFirstPage, () => {
      setPhase("error");
    });
  }

  async function loadMore() {
    try {
      await list.loadMore((cursor) => listProjects(archived, cursor));
    } catch {
      setMessage(t("projects.list.loadMoreFailed"));
    }
  }

  // An empty list offers it with its sentence; a new project never fills the archived one.
  const newInHeader = archived || phase === "error" || (phase === "ready" && projects.length > 0);

  return (
    <Page kind="list" className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("projects.title")}</h1>
        <div className="flex flex-wrap gap-2">
          {canRecoverProjects && (
            <Button asChild variant="outline">
              <Link href="/projects/access-recovery">{t("projects.recovery.title")}</Link>
            </Button>
          )}
          {canManageProjects && <PreviewImportDialog />}
          {canManageProjects && newInHeader && <NewProjectDialog />}
        </div>
      </div>

      <nav aria-label={t("projects.list.views")} className="flex gap-1">
        {VIEWS.map((item) => (
          <Link
            key={item.view}
            href={item.href}
            aria-current={item.view === view ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
              item.view === view
                ? "bg-muted font-medium text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t(item.labelKey)}
          </Link>
        ))}
      </nav>

      <div role="status" className="min-h-5 text-sm text-muted-foreground">
        {message}
      </div>

      {phase === "loading" && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t("projects.list.loading")}</p>
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}

      {phase === "error" && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {t("projects.list.loadFailed")}
          </p>
          <Button variant="outline" size="sm" onClick={retry}>
            {t("projects.retry")}
          </Button>
        </div>
      )}

      {phase === "ready" && projects.length === 0 && (
        <EmptyState
          icon={archived ? ArchiveIcon : FolderKanbanIcon}
          action={canManageProjects && !archived && <NewProjectDialog />}
        >
          {archived ? t("projects.list.emptyArchived") : t("projects.list.empty")}
        </EmptyState>
      )}

      {phase === "ready" && projects.length > 0 && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("projects.list.project")}</TableHead>
                <TableHead className="w-32">{t("projects.list.key")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {projects.map((project) => (
                <TableRow key={project.id}>
                  <TableCell className="max-w-0 truncate">
                    <Link
                      href={`/projects/${project.key}`}
                      className="font-medium underline-offset-4 hover:underline focus-visible:underline"
                    >
                      {project.name}
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{project.key}</TableCell>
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
    </Page>
  );
}
