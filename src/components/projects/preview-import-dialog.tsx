"use client";

import { useId, useState } from "react";

import { FieldHelp } from "@/components/field-help/field-help";
import { useInterfaceLanguage } from "@/components/interface-language";
import { LINK_GROUPS } from "@/components/task/link-readings";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { callApi } from "@/lib/api-client";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import type { ProjectImportPreview } from "@/lib/schemas/project-import";
import { previewProjectImportContract } from "@/lib/schemas/project-import";
import { projectKeySchema } from "@/lib/schemas/projects";

type AccountMatch = ProjectImportPreview["identities"]["accounts"][number];
type TeamMatch = ProjectImportPreview["identities"]["teams"][number];

/** Inspect an export before creating a project (WS-212). Nothing is created. */
export function PreviewImportDialog() {
  const id = useId();
  const { t } = useInterfaceLanguage();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [destinationKey, setDestinationKey] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<ProjectImportPreview | null>(null);

  function reset() {
    setFile(null);
    setDestinationKey("");
    setKeyError(null);
    setFormError(null);
    setPreview(null);
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setPreview(null);
    if (file === null) {
      setFormError(t("projects.import.fileRequired"));
      return;
    }
    const key = destinationKey.trim();
    if (key !== "" && !projectKeySchema.safeParse(key).success) {
      setKeyError(t("projects.new.keyRule"));
      return;
    }
    setKeyError(null);
    setPending(true);
    try {
      const result = await callApi(previewProjectImportContract, {
        ...(key === "" ? {} : { query: { destinationKey: key } }),
        binary: {
          body: new Blob([await file.arrayBuffer()]),
          mediaType: "application/json",
        },
      });
      setPreview(result);
    } catch (failure) {
      setFormError(problemSentence(failure, t, { fallback: "projects.import.failed" }));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">{t("projects.import.open")}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("projects.import.open")}</DialogTitle>
          <DialogDescription>{t("projects.import.description")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-file`} className="text-sm font-medium">
              {t("projects.import.file")}
            </label>
            <input
              id={`${id}-file`}
              type="file"
              accept="application/json,.json"
              className="block max-w-full text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1"
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null);
              }}
            />
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center gap-1">
              <label htmlFor={`${id}-key`} className="text-sm font-medium">
                {t("projects.import.destinationKey")}
              </label>
              <FieldHelp field="projectKey" />
            </div>
            <Input
              id={`${id}-key`}
              value={destinationKey}
              aria-invalid={keyError === null ? undefined : true}
              aria-describedby={keyError === null ? undefined : `${id}-key-error`}
              onChange={(event) => {
                setDestinationKey(event.target.value.toUpperCase());
              }}
              autoComplete="off"
              className="uppercase"
            />
            <p className="text-xs text-muted-foreground">{t("projects.import.destinationHint")}</p>
            {keyError === null ? null : (
              <p id={`${id}-key-error`} className="text-sm text-destructive">
                {keyError}
              </p>
            )}
          </div>
          {formError === null ? null : (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}
          {preview === null ? null : <PreviewResult preview={preview} />}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? t("projects.import.pending") : t("projects.import.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MatchList({
  accounts,
  teams,
}: Readonly<{ accounts: readonly AccountMatch[]; teams: readonly TeamMatch[] }>) {
  const { t } = useInterfaceLanguage();
  if (accounts.length === 0 && teams.length === 0) {
    return <p>{t("projects.import.none")}</p>;
  }
  return (
    <ul className="grid gap-1">
      {accounts.map((account) => (
        <li key={account.sourceAccountId}>
          {account.name}:{" "}
          {account.destinationAccountId === null
            ? t("projects.import.unmatched")
            : t("projects.import.matched")}
        </li>
      ))}
      {teams.map((team) => (
        <li key={team.sourceTeamId}>
          {team.name}:{" "}
          {team.destinationTeamId === null
            ? t("projects.import.unmatched")
            : t("projects.import.matched")}
        </li>
      ))}
    </ul>
  );
}

function PreviewResult({ preview }: Readonly<{ preview: ProjectImportPreview }>) {
  const { t } = useInterfaceLanguage();
  return (
    <div className="grid gap-3 text-sm">
      <p>
        {preview.destinationKey.taken
          ? t("projects.import.keyTaken")
          : t("projects.import.keyFree", { key: preview.destinationKey.value })}
      </p>
      <section className="grid gap-1" aria-label={t("projects.import.links")}>
        <h3 className="font-medium">{t("projects.import.internal")}</h3>
        <p>
          {preview.links.internal.length === 0
            ? t("projects.import.none")
            : String(preview.links.internal.length)}
        </p>
        <h3 className="font-medium">{t("projects.import.external")}</h3>
        {preview.links.external.length === 0 ? (
          <p>{t("projects.import.none")}</p>
        ) : (
          <ul>
            {preview.links.external.map((link) => {
              const group = LINK_GROUPS.find(
                (each) => each.type === link.type && each.direction === link.direction,
              );
              return (
                <li key={`${link.taskId}:${link.type}:${link.direction}:${link.otherTaskKey}`}>
                  {t("projects.import.externalItem", {
                    otherProjectKey: link.otherProjectKey,
                    otherTaskKey: link.otherTaskKey,
                    reading: t(group?.reading ?? "taskPage.links.reading.relatesTo"),
                  })}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="grid gap-1" aria-label={t("projects.import.identities")}>
        <h3 className="font-medium">{t("projects.import.identities")}</h3>
        <MatchList accounts={preview.identities.accounts} teams={preview.identities.teams} />
      </section>
      <section className="grid gap-1" aria-label={t("projects.import.grants")}>
        <h3 className="font-medium">{t("projects.import.grants")}</h3>
        <p>
          {preview.grants.restricted
            ? t("projects.import.restricted")
            : t("projects.import.organization")}
        </p>
        <MatchList accounts={preview.grants.accounts} teams={preview.grants.teams} />
      </section>
    </div>
  );
}
