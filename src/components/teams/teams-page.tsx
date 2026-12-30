"use client";

import { UsersIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import {
  createTeamContract,
  listTeamsContract,
  type TeamPage as TeamListPage,
  type TeamSummary,
} from "@/lib/schemas/teams";

import { TeamNameDialog } from "./team-name-dialog";

const PAGE_SIZE = 50;

function listTeams(cursor?: string): Promise<TeamListPage> {
  return callApi(listTeamsContract, { query: { limit: PAGE_SIZE, cursor } });
}

type Phase = "loading" | "error" | "ready";

/** The list of teams (WS-035). Managers and Admins also create teams here. */
export function TeamsPage({ canManageTeams }: Readonly<{ canManageTeams: boolean }>) {
  const router = useRouter();
  const { t } = useInterfaceLanguage();
  const list = usePagedList<TeamSummary>();
  const { items: teams, nextCursor, loadingMore, show } = list;
  const [phase, setPhase] = useState<Phase>("loading");
  const [message, setMessage] = useState("");

  function showFirstPage(page: TeamListPage) {
    show(page);
    setPhase("ready");
  }

  useEffect(() => {
    let cancelled = false;
    listTeams().then(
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
  }, [show]);

  function retry() {
    setPhase("loading");
    listTeams().then(showFirstPage, () => {
      setPhase("error");
    });
  }

  async function loadMore() {
    try {
      await list.loadMore((cursor) => listTeams(cursor));
    } catch {
      setMessage(t("teams.list.loadMoreFailed"));
    }
  }

  async function create(name: string) {
    const team = await callApi(createTeamContract, { body: { name } });
    setMessage(t("teams.new.created", { name: team.name }));
    router.push(`/teams/${team.id}`);
  }

  const newTeam = canManageTeams && (
    <TeamNameDialog
      trigger={<Button>{t("teams.new.open")}</Button>}
      title={t("teams.new.title")}
      description={t("teams.new.description")}
      submitLabel={t("teams.new.submit")}
      onSubmit={create}
    />
  );

  return (
    <Page kind="list" className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("teams.title")}</h1>
        {/* Once the list is read, so the button never moves under an open dialog. */}
        {(phase === "error" || (phase === "ready" && teams.length > 0)) && newTeam}
      </div>

      <div role="status" className="min-h-5 text-sm text-muted-foreground">
        {message}
      </div>

      {phase === "loading" && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t("teams.list.loading")}</p>
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}

      {phase === "error" && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {t("teams.list.loadFailed")}
          </p>
          <Button variant="outline" size="sm" onClick={retry}>
            {t("teams.retry")}
          </Button>
        </div>
      )}

      {phase === "ready" && teams.length === 0 && (
        <EmptyState icon={UsersIcon} action={newTeam}>
          {t("teams.list.empty")}
        </EmptyState>
      )}

      {phase === "ready" && teams.length > 0 && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("teams.list.team")}</TableHead>
                <TableHead className="w-24 text-right">{t("teams.list.members")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {teams.map((team) => (
                <TableRow key={team.id}>
                  <TableCell className="max-w-0 truncate">
                    <Link
                      href={`/teams/${team.id}`}
                      className="font-medium underline-offset-4 hover:underline focus-visible:underline"
                    >
                      {team.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{team.memberCount}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {nextCursor !== null && (
            <div>
              <Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()}>
                {t("teams.loadMore")}
              </Button>
            </div>
          )}
        </>
      )}
    </Page>
  );
}
