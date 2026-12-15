"use client";

import { useRouter } from "next/navigation";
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
import { callApi, everyPage } from "@/lib/api-client";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import { listPeopleContract } from "@/lib/schemas/people";
import type { ProjectImportPreview } from "@/lib/schemas/project-import";
import {
  confirmProjectImportContract,
  previewProjectImportContract,
  type ProjectImportConfirmation,
} from "@/lib/schemas/project-import";
import { projectKeySchema } from "@/lib/schemas/projects";
import { listTeamsContract } from "@/lib/schemas/teams";

import { ProjectGrantPicker } from "./project-grant-picker";

type AccountMatch = ProjectImportPreview["identities"]["accounts"][number];
type TeamMatch = ProjectImportPreview["identities"]["teams"][number];
type LinkType = ProjectImportPreview["links"]["internal"][number]["type"];
type LinkDirection = ProjectImportPreview["links"]["external"][number]["direction"];

function linkReading(type: LinkType, direction: LinkDirection) {
  return (
    LINK_GROUPS.find((each) => each.type === type && each.direction === direction)?.reading ??
    "taskPage.links.reading.relatesTo"
  );
}

interface Choice {
  id: string;
  name: string;
}
const NO_GRANTS = { accountIds: [], teamIds: [] };

function optionIds(event: React.ChangeEvent<HTMLSelectElement>): string[] {
  return Array.from(event.currentTarget.selectedOptions, ({ value }) => value);
}

function chosen(value: string | undefined): string | null {
  if (value === undefined || value === "") return null;
  return value;
}

/** Inspect and confirm an import of a Symdeck project export (WT-24). */
export function PreviewImportDialog() {
  const router = useRouter();
  const id = useId();
  const { t } = useInterfaceLanguage();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [destinationKey, setDestinationKey] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<ProjectImportPreview | null>(null);
  const [targets, setTargets] = useState<{ accounts: Choice[]; teams: Choice[] } | null>(null);
  const [accountValues, setAccountValues] = useState<Record<string, string>>({});
  const [teamValues, setTeamValues] = useState<Record<string, string>>({});
  const [grants, setGrants] = useState<ProjectImportConfirmation["grants"]>(NO_GRANTS);
  const [extraGrants, setExtraGrants] = useState<Choice[]>([]);
  const [importing, setImporting] = useState(false);

  function clearPreview() {
    setPreview(null);
    setTargets(null);
    setAccountValues({});
    setTeamValues({});
    setGrants(NO_GRANTS);
    setExtraGrants([]);
  }

  function reset() {
    setFile(null);
    setDestinationKey("");
    setKeyError(null);
    setFormError(null);
    clearPreview();
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    clearPreview();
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
          body: new Blob([file]),
          mediaType: "application/json",
        },
      });
      setPreview(result);
      const [people, teams] = await Promise.all([
        everyPage(listPeopleContract, { query: { limit: 100 } }),
        everyPage(listTeamsContract, { query: { limit: 100 } }),
      ]);
      const accounts = people.filter((person) => person.active);
      setTargets({ accounts, teams });
      const accountIds = new Set(accounts.map((account) => account.id));
      const teamIds = new Set(teams.map((team) => team.id));
      setAccountValues(
        Object.fromEntries(
          result.identities.accounts.flatMap((account) =>
            account.destinationAccountId && accountIds.has(account.destinationAccountId)
              ? [[account.sourceAccountId, account.destinationAccountId]]
              : [],
          ),
        ),
      );
      setTeamValues(
        Object.fromEntries(
          result.identities.teams.flatMap((team) =>
            team.destinationTeamId && teamIds.has(team.destinationTeamId)
              ? [[team.sourceTeamId, team.destinationTeamId]]
              : [],
          ),
        ),
      );
    } catch (failure) {
      setFormError(problemSentence(failure, t, { fallback: "projects.import.failed" }));
    } finally {
      setPending(false);
    }
  }

  const trimmedKey = destinationKey.trim();
  const key = trimmedKey === "" ? (preview?.destinationKey.value ?? "") : trimmedKey;
  const canConfirm =
    preview !== null &&
    targets !== null &&
    projectKeySchema.safeParse(key).success &&
    !(preview.destinationKey.taken && key === preview.destinationKey.value);

  async function confirm() {
    if (!file || !preview || !canConfirm) return;
    setFormError(null);
    setImporting(true);
    try {
      const confirmation: ProjectImportConfirmation = {
        fingerprint: preview.fingerprint,
        destinationKey: key,
        accounts: preview.identities.accounts.map(({ sourceAccountId }) => ({
          sourceId: sourceAccountId,
          destinationId: chosen(accountValues[sourceAccountId]),
        })),
        teams: preview.identities.teams.map(({ sourceTeamId }) => ({
          sourceId: sourceTeamId,
          destinationId: chosen(teamValues[sourceTeamId]),
        })),
        grants: preview.grants.restricted
          ? {
              accountIds: [...grants.accountIds, ...extraGrants.map(({ id }) => id)],
              teamIds: grants.teamIds,
            }
          : NO_GRANTS,
      };
      const [first, second, third] = new Uint8Array(await file.slice(0, 3).arrayBuffer());
      const document = first === 0xef && second === 0xbb && third === 0xbf ? file.slice(3) : file;
      const project = await callApi(confirmProjectImportContract, {
        binary: {
          mediaType: "application/json",
          body: new Blob([
            '{"confirmation":',
            JSON.stringify(confirmation),
            ',"document":',
            document,
            "}",
          ]),
        },
      });
      setOpen(false);
      router.push(`/projects/${project.key}`);
    } catch (failure) {
      setFormError(problemSentence(failure, t, { fallback: "projects.import.confirmFailed" }));
    } finally {
      setImporting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && (pending || importing)) return;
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
              disabled={pending || importing}
              accept="application/json,.json"
              className="block max-w-full text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1"
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null);
                clearPreview();
                setFormError(null);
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
              disabled={pending || importing}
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
          {preview && targets && (
            <fieldset disabled={importing} className="grid gap-3 text-sm">
              <legend className="font-medium">{t("projects.import.choices")}</legend>
              {preview.identities.accounts
                .filter(({ kind }) => kind === "human")
                .map((account) => (
                  <MappingChoice
                    key={account.sourceAccountId}
                    name={account.name}
                    options={targets.accounts}
                    value={accountValues[account.sourceAccountId] ?? ""}
                    onChange={(value) => {
                      setAccountValues({ ...accountValues, [account.sourceAccountId]: value });
                    }}
                  />
                ))}
              {preview.identities.teams.map((team) => (
                <MappingChoice
                  key={team.sourceTeamId}
                  name={team.name}
                  options={targets.teams}
                  value={teamValues[team.sourceTeamId] ?? ""}
                  onChange={(value) => {
                    setTeamValues({ ...teamValues, [team.sourceTeamId]: value });
                  }}
                />
              ))}
              {preview.grants.restricted && (
                <fieldset className="grid gap-2">
                  <legend className="font-medium">{t("projects.import.grants")}</legend>
                  <p>{t("projects.import.creatorGrant")}</p>
                  <label className="grid gap-1">
                    {t("projects.import.accountAccess")}
                    <select
                      multiple
                      value={grants.accountIds}
                      className="min-w-0 rounded-md border bg-background px-2 py-1"
                      onChange={(event) => {
                        setGrants({ ...grants, accountIds: optionIds(event) });
                      }}
                    >
                      {targets.accounts
                        .filter(({ id }) => !extraGrants.some((account) => account.id === id))
                        .map(({ id, name }) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="grid gap-1">
                    {t("projects.import.teamAccess")}
                    <select
                      multiple
                      value={grants.teamIds}
                      className="min-w-0 rounded-md border bg-background px-2 py-1"
                      onChange={(event) => {
                        setGrants({ ...grants, teamIds: optionIds(event) });
                      }}
                    >
                      {targets.teams.map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <ProjectGrantPicker
                    disabled={importing}
                    excluded={new Set([...grants.accountIds, ...extraGrants.map(({ id }) => id)])}
                    onSelect={(account) => {
                      setExtraGrants([...extraGrants, account]);
                    }}
                  />
                  {extraGrants.map((account) => (
                    <Button
                      type="button"
                      key={account.id}
                      variant="outline"
                      onClick={() => {
                        setExtraGrants(extraGrants.filter(({ id }) => id !== account.id));
                      }}
                    >
                      {t("projects.access.revoke", { name: account.name })}
                    </Button>
                  ))}
                </fieldset>
              )}
            </fieldset>
          )}
          <DialogFooter>
            <Button
              type="submit"
              variant={preview ? "outline" : "default"}
              disabled={pending || importing}
            >
              {pending ? t("projects.import.pending") : t("projects.import.submit")}
            </Button>
            {preview && targets && (
              <Button
                type="button"
                disabled={!canConfirm || pending || importing}
                onClick={() => void confirm()}
              >
                {t(importing ? "projects.import.importing" : "projects.import.confirm")}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MappingChoice({
  name,
  options,
  value,
  onChange,
}: Readonly<{
  name: string;
  options: readonly Choice[];
  value: string;
  onChange: (value: string) => void;
}>) {
  const { t } = useInterfaceLanguage();
  return (
    <label className="grid gap-1">
      {name}
      <select
        value={value}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
        className="min-w-0 rounded-md border bg-background px-2 py-1"
      >
        <option value="">{t("projects.import.unmatched")}</option>
        {options.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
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
  const { language, t } = useInterfaceLanguage();
  const bytes = new Intl.NumberFormat(language, { style: "unit", unit: "byte" });
  return (
    <div className="grid gap-3 text-sm">
      <p>
        {preview.destinationKey.taken
          ? t("projects.import.keyTaken")
          : t("projects.import.keyFree", { key: preview.destinationKey.value })}
      </p>
      <section className="grid gap-1" aria-label={t("projects.import.links")}>
        <h3 className="font-medium">{t("projects.import.internal")}</h3>
        {preview.links.internal.length === 0 ? (
          <p>{t("projects.import.none")}</p>
        ) : (
          <ul>
            {preview.links.internal.map((link) => (
              <li key={`${link.fromTaskId}:${link.toTaskId}:${link.type}`}>
                {t("projects.import.internalItem", {
                  fromTaskKey: link.fromTaskKey,
                  toTaskKey: link.toTaskKey,
                  reading: t(linkReading(link.type, "outgoing")),
                })}
              </li>
            ))}
          </ul>
        )}
        <h3 className="font-medium">{t("projects.import.external")}</h3>
        {preview.links.external.length === 0 ? (
          <p>{t("projects.import.none")}</p>
        ) : (
          <ul>
            {preview.links.external.map((link) => (
              <li key={`${link.taskId}:${link.type}:${link.direction}:${link.otherTaskKey}`}>
                {t("projects.import.externalItem", {
                  otherProjectKey: link.otherProjectKey,
                  otherTaskKey: link.otherTaskKey,
                  otherTaskTitle: link.otherTaskTitle,
                  reading: t(linkReading(link.type, link.direction)),
                })}
              </li>
            ))}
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
      <p>
        {t("projects.import.storage", {
          bytes: bytes.format(preview.storage.bytes),
          limit: bytes.format(preview.storage.limitBytes),
          perFile: bytes.format(preview.storage.fileLimitBytes),
        })}
      </p>
    </div>
  );
}
