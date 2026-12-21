"use client";

import { FolderKanbanIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiFailure, callApi, everyPage } from "@/lib/api-client";
import { listAccountsContract, type ManagedAccount } from "@/lib/schemas/accounts";
import {
  listRecoverableProjectsContract,
  type RecoverableProject,
  recoverProjectAccessContract,
} from "@/lib/schemas/project-access-recovery";

export function ProjectAccessRecovery() {
  const { t } = useInterfaceLanguage();
  const [projects, setProjects] = useState<RecoverableProject[] | null>();
  const [attempt, setAttempt] = useState(0);
  const [recovered, setRecovered] = useState("");

  useEffect(() => {
    let active = true;
    void everyPage(listRecoverableProjectsContract).then(
      (items) => {
        if (active) setProjects(items);
      },
      () => {
        if (active) setProjects(null);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  function projectRecovered(project: RecoverableProject) {
    setProjects((current) => current?.filter(({ id }) => id !== project.id));
    setRecovered(t("projects.recovery.restored", { key: project.key }));
  }

  return (
    <Page kind="list" className="gap-4">
      <div>
        <Link href="/projects" className="text-sm text-muted-foreground hover:underline">
          {t("projects.title")}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{t("projects.recovery.title")}</h1>
      </div>
      {recovered && <p role="status">{recovered}</p>}
      {projects === undefined && <p role="status">{t("projects.list.loading")}</p>}
      {projects === null && (
        <div className="flex items-center gap-2">
          <p role="alert">{t("projects.list.loadFailed")}</p>
          <Button
            variant="outline"
            onClick={() => {
              setProjects(undefined);
              setAttempt((current) => current + 1);
            }}
          >
            {t("projects.retry")}
          </Button>
        </div>
      )}
      {projects?.length === 0 && (
        <EmptyState icon={FolderKanbanIcon}>{t("projects.recovery.empty")}</EmptyState>
      )}
      {projects && projects.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("projects.list.project")}</TableHead>
              <TableHead>{t("projects.list.key")}</TableHead>
              <TableHead>{t("projects.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projects.map((project) => (
              <TableRow key={project.id}>
                <TableCell className="max-w-0 truncate">{project.name}</TableCell>
                <TableCell className="font-mono text-xs">{project.key}</TableCell>
                <TableCell className="w-24">
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button
                        variant="outline"
                        aria-label={t("projects.recovery.recoverFor", { key: project.key })}
                      >
                        {t("projects.recovery.recover")}
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <RecoveryForm
                        project={project}
                        onRecovered={() => {
                          projectRecovered(project);
                        }}
                      />
                    </DialogContent>
                  </Dialog>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Page>
  );
}

function RecoveryForm({
  project,
  onRecovered,
}: Readonly<{ project: RecoverableProject; onRecovered: () => void }>) {
  const { language, t } = useInterfaceLanguage();
  const id = useId();
  const [people, setPeople] = useState<ManagedAccount[] | null>();
  const [accountId, setAccountId] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const managers = people
    ?.filter(({ role, status }) => role === "manager" && status === "active")
    .sort((a, b) => a.name.localeCompare(b.name, language));

  useEffect(() => {
    let active = true;
    void everyPage(listAccountsContract).then(
      (accounts) => {
        if (active) setPeople(accounts);
      },
      () => {
        if (active) setPeople(null);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  async function recover() {
    if (!accountId || pending) return;
    setPending(true);
    setFailure("");
    try {
      await callApi(recoverProjectAccessContract, {
        params: { projectId: project.id },
        body: { accountId },
      });
      onRecovered();
    } catch (error) {
      setFailure(
        t(
          error instanceof ApiFailure && error.status === 409
            ? "projects.recovery.alreadyManaged"
            : "projects.recovery.failed",
        ),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void recover();
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("projects.recovery.title")}</DialogTitle>
        <DialogDescription>
          {t("projects.recovery.confirm", { key: project.key })}
        </DialogDescription>
      </DialogHeader>
      {people === undefined && <p role="status">{t("projects.recovery.loadingManagers")}</p>}
      {people === null && <p role="alert">{t("projects.recovery.managersFailed")}</p>}
      {managers?.length === 0 && <p>{t("projects.recovery.noManagers")}</p>}
      {managers && managers.length > 0 && (
        <div className="grid gap-1.5">
          <label htmlFor={id} className="font-medium">
            {t("projects.recovery.manager")}
          </label>
          <select
            id={id}
            className="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm focus-visible:outline-ring"
            value={accountId}
            disabled={pending}
            onChange={(event) => {
              setAccountId(event.target.value);
            }}
            required
          >
            <option value="">{t("projects.recovery.chooseManager")}</option>
            {managers.map((manager) => (
              <option key={manager.id} value={manager.id}>
                {manager.name} ({manager.email})
              </option>
            ))}
          </select>
        </div>
      )}
      {failure && (
        <p role="alert" className="text-destructive">
          {failure}
        </p>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            {t("projects.cancel")}
          </Button>
        </DialogClose>
        <Button type="submit" disabled={!accountId || pending}>
          {t("projects.recovery.submit")}
        </Button>
      </DialogFooter>
    </form>
  );
}
