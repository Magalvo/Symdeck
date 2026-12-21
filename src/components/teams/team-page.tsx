"use client";

import { UsersIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { AccountAvatar } from "@/components/account-avatar";
import { DangerZone } from "@/components/danger-zone";
import { EmptyState } from "@/components/empty-state";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";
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
import { Badge } from "@/components/ui/badge";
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
import { ApiFailure, callApi } from "@/lib/api-client";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import type { Person } from "@/lib/schemas/people";
import {
  deleteTeamContract,
  getTeamContract,
  removeTeamMemberContract,
  type Team,
  updateTeamContract,
} from "@/lib/schemas/teams";

import { AddMemberDialog } from "./add-member-dialog";
import { TeamNameDialog } from "./team-name-dialog";

type Phase = "loading" | "missing" | "error" | "ready";

/** One team and its members (WS-035). Managers and Admins also change it here. */
export function TeamPage({
  teamId,
  canManageTeams,
}: Readonly<{ teamId: string; canManageTeams: boolean }>) {
  const router = useRouter();
  const { t } = useInterfaceLanguage();
  const [team, setTeam] = useState<Team | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [message, setMessage] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);

  function load(): Promise<void> {
    return callApi(getTeamContract, { params: { teamId } }).then(
      (loaded) => {
        setTeam(loaded);
        setPhase("ready");
      },
      (failure: unknown) => {
        setPhase(failure instanceof ApiFailure && failure.status === 404 ? "missing" : "error");
      },
    );
  }

  useEffect(() => {
    let cancelled = false;
    callApi(getTeamContract, { params: { teamId } }).then(
      (loaded) => {
        if (cancelled) return;
        setTeam(loaded);
        setPhase("ready");
      },
      (failure: unknown) => {
        if (cancelled) return;
        setPhase(failure instanceof ApiFailure && failure.status === 404 ? "missing" : "error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [teamId]);

  async function rename(name: string) {
    const renamed = await callApi(updateTeamContract, { params: { teamId }, body: { name } });
    setTeam(renamed);
    setMessage(t("teams.page.renamed", { name: renamed.name }));
  }

  async function remove(current: Team, person: Person) {
    try {
      await callApi(removeTeamMemberContract, {
        params: { teamId: current.id, accountId: person.id },
      });
      setTeam((shown) =>
        shown === null
          ? shown
          : { ...shown, members: shown.members.filter((member) => member.id !== person.id) },
      );
      setMessage(t("teams.page.removed", { name: person.name, team: current.name }));
    } catch {
      setMessage(t("teams.page.removeFailed", { name: person.name }));
    }
  }

  async function destroy(current: Team) {
    try {
      await callApi(deleteTeamContract, { params: { teamId: current.id } });
      router.push("/teams");
    } catch (failure) {
      setMessage(problemSentence(failure, t, { fallback: "teams.page.deleteFailed" }));
    }
  }

  return (
    <Page kind="detail" className="gap-4">
      <div>
        <Link
          href="/teams"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:underline"
        >
          {t("teams.page.all")}
        </Link>
      </div>

      {phase === "loading" && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t("teams.page.loading")}</p>
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}

      {phase === "missing" && <p className="text-sm">{t("teams.page.missing")}</p>}

      {phase === "error" && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {t("teams.page.loadFailed")}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPhase("loading");
              void load();
            }}
          >
            {t("teams.retry")}
          </Button>
        </div>
      )}

      {phase === "ready" && team !== null && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">
              {team.name}
            </h1>
            {canManageTeams && (
              <div className="flex flex-wrap gap-2">
                <AddMemberDialog
                  team={team}
                  onAdded={(updated, person) => {
                    setTeam(updated);
                    setMessage(t("teams.page.added", { name: person.name, team: updated.name }));
                  }}
                />
                <TeamNameDialog
                  key={team.name}
                  trigger={<Button variant="outline">{t("teams.page.rename")}</Button>}
                  title={t("teams.page.renameTitle")}
                  description={t("teams.page.renameDescription")}
                  submitLabel={t("teams.save")}
                  initialName={team.name}
                  onSubmit={rename}
                />
              </div>
            )}
          </div>

          {team.members.length === 0 ? (
            <EmptyState icon={UsersIcon}>{t("teams.page.empty")}</EmptyState>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("teams.page.member")}</TableHead>
                  {canManageTeams && (
                    <TableHead className="w-24 text-right">{t("teams.actions")}</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {team.members.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell className="max-w-0">
                      <div className="flex min-w-0 items-center gap-2">
                        <AccountAvatar accountId={member.id} name={member.name} />
                        <span className="truncate">{member.name}</span>
                        {!member.active && (
                          <Badge variant="secondary">{t("teams.page.deactivated")}</Badge>
                        )}
                      </div>
                    </TableCell>
                    {canManageTeams && (
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t("teams.page.removeName", {
                            name: member.name,
                            team: team.name,
                          })}
                          onClick={() => void remove(team, member)}
                        >
                          {t("teams.page.remove")}
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </>
      )}

      <div role="status" className="min-h-5 text-sm text-muted-foreground">
        {message}
      </div>

      {phase === "ready" && team !== null && canManageTeams && (
        <DangerZone description={t("teams.page.deleteDescription")}>
          <Button
            ref={deleteButton}
            variant="destructive"
            onClick={() => {
              setConfirmingDelete(true);
            }}
          >
            {t("teams.page.delete")}
          </Button>
          <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
            <AlertDialogContent
              onCloseAutoFocus={(event) => {
                // Opened without a trigger, so the dialog cannot find the button by itself.
                event.preventDefault();
                deleteButton.current?.focus();
              }}
            >
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t("teams.page.deleteTitle", { name: team.name })}
                </AlertDialogTitle>
                <AlertDialogDescription>{t("teams.page.deleteDescription")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("teams.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    setConfirmingDelete(false);
                    void destroy(team);
                  }}
                >
                  {t("teams.delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </DangerZone>
      )}
    </Page>
  );
}
