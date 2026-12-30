"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { DangerZone } from "@/components/danger-zone";
import { useInterfaceLanguage } from "@/components/interface-language";
import { isNewer } from "@/components/live-sync/version";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { callApi, conflictCurrent } from "@/lib/api-client";
import { problemSentence } from "@/lib/i18n/problem-sentence";
import {
  archiveProjectContract,
  getProjectContract,
  projectNameSchema,
  unarchiveProjectContract,
  updateProjectContract,
} from "@/lib/schemas/projects";

import { ExportProjectButton } from "./export-project-button";
import { useProjectEventListener } from "./project-events";
import { useProject } from "./project-frame";
import { useSettingsFormId, useSettingsPart } from "./settings-form";

/**
 * Name and description, archive and unarchive (WS-036 section 5). Name and description save
 * with the page's one Save (WS-199); archive and unarchive act at once, from the danger zone
 * at the foot of the page, after the other sections, `children` (WS-250).
 */
export function DetailsSection({
  announce,
  children,
}: Readonly<{ announce: (message: string) => void; children: ReactNode }>) {
  const id = useId();
  const { t } = useInterfaceLanguage();
  const { project, setProject } = useProject();
  const archived = project.archivedAt !== null;
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [version, setVersion] = useState(project.version);
  const [nameError, setNameError] = useState<string | null>(null);
  const [confirmingArchive, setConfirmingArchive] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const formId = useSettingsFormId();

  // Archiving swaps "Archive project" for "Unarchive project" and back. When the swap comes
  // from this page, the focus moves to the button that replaced the one used, instead of
  // falling to the body (WS-129 section 2); a live update from someone else moves nothing.
  const archiveButton = useRef<HTMLButtonElement>(null);
  const unarchiveButton = useRef<HTMLButtonElement>(null);
  const focusAfterSwap = useRef(false);
  useEffect(() => {
    if (!focusAfterSwap.current) return;
    focusAfterSwap.current = false;
    (archived ? unarchiveButton : archiveButton).current?.focus();
  }, [archived]);

  // Live (WS-049 section 5): the frame sets a project someone else changed. The form takes
  // it unless it has unsaved edits; then it keeps them and its version, so the next save
  // gets the conflict and shows their version first. While the form's own save runs, the
  // answer decides (WS-235).
  const [basedOn, setBasedOn] = useState(project);
  const [keepEdits, setKeepEdits] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = name !== basedOn.name || description !== basedOn.description;
  if (basedOn !== project && !saving) {
    setBasedOn(project);
    if (keepEdits && project.version > version) {
      setKeepEdits(false);
    } else if (project.version > version) {
      setName(project.name);
      setDescription(project.description);
      setVersion(project.version);
    }
  }

  // The version the form holds, whether it has unsaved edits and whether its own save is
  // running, written when the form takes a version rather than after the next render: the
  // save's own event may arrive before that render (WS-235). A version heard while the save
  // runs is held, and checked against the version the save produced when it answers.
  const live = useRef({ version: project.version, dirty: false, saving: false, heard: 0 });
  useEffect(() => {
    live.current.version = Math.max(live.current.version, version);
    live.current.dirty = dirty;
  });

  /**
   * A project version heard of: someone else's change if newer than the form's. With
   * nothing unsaved the form takes the project the frame reads; after its own save, the
   * frame holds the save's answer, so the form reads theirs.
   */
  function changedTo(heard: number, afterSave: boolean) {
    if (!isNewer(live.current.version, heard)) return;
    if (live.current.dirty) {
      setKeepEdits(true);
      announce(t("projects.settings.details.changedWhileEditing"));
    } else if (afterSave) {
      callApi(getProjectContract, { params: { projectId: project.key } }).then(
        setProject,
        () => undefined,
      );
    }
  }

  useProjectEventListener({
    onEvent: (event) => {
      if (event.type !== "project.changed") return;
      if (live.current.saving) live.current.heard = Math.max(live.current.heard, event.version);
      else changedTo(event.version, false);
    },
  });

  function show(current: typeof project) {
    live.current.version = current.version;
    live.current.dirty = false;
    setProject(current);
    setName(current.name);
    setDescription(current.description);
    setVersion(current.version);
  }

  /**
   * Marks the form's own save running or answered; a version heard meanwhile is checked
   * then. The state, besides the ref, stops the render above taking the frame's project
   * while the save runs (the triage form takes nothing on render, so it needs only the ref).
   */
  function setOwnSave(running: boolean) {
    live.current.saving = running;
    setSaving(running);
    if (running) return;
    const heard = live.current.heard;
    live.current.heard = 0;
    changedTo(heard, true);
  }

  // Saved by the page's one Save (WS-199); an archived project registers nothing.
  useSettingsPart(
    archived
      ? null
      : {
          name: "details",
          dirty,
          version,
          check() {
            if (projectNameSchema.safeParse(name).success) {
              setNameError(null);
              return true;
            }
            setNameError(
              name.trim() === ""
                ? t("projects.field.nameRequired")
                : t("projects.field.nameTooLong"),
            );
            nameInput.current?.focus();
            return false;
          },
          async save(baseVersion) {
            setOwnSave(true);
            try {
              const current = await callApi(updateProjectContract, {
                params: { projectId: project.key },
                body: { name, description, version: baseVersion },
              });
              show(current);
              return { ok: true, version: current.version };
            } catch (failure) {
              const current = conflictCurrent(updateProjectContract, failure);
              if (current !== null) {
                show(current);
                return { ok: false, message: t("projects.settings.conflict") };
              }
              return {
                ok: false,
                message: problemSentence(failure, t, { fallback: "projects.settings.saveFailed" }),
              };
            } finally {
              setOwnSave(false);
            }
          },
          discard() {
            setKeepEdits(false);
            setNameError(null);
            setName(project.name);
            setDescription(project.description);
            setVersion(project.version);
          },
        },
  );

  async function archive(to: boolean) {
    try {
      const params = { projectId: project.key };
      const current = await (to
        ? callApi(archiveProjectContract, { params })
        : callApi(unarchiveProjectContract, { params }));
      focusAfterSwap.current = (current.archivedAt !== null) !== archived;
      show(current);
      announce(
        t(to ? "projects.settings.details.archived" : "projects.settings.details.unarchived", {
          key: project.key,
        }),
      );
    } catch {
      announce(
        t(
          to
            ? "projects.settings.details.archiveFailed"
            : "projects.settings.details.unarchiveFailed",
        ),
      );
    }
  }

  return (
    <>
      <section aria-labelledby={`${id}-heading`} className="grid gap-4">
        <h2 id={`${id}-heading`} className="text-lg font-semibold">
          {t("projects.settings.details.title")}
        </h2>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-name`} className="text-sm font-medium">
              {t("projects.field.name")}
            </label>
            <Input
              ref={nameInput}
              id={`${id}-name`}
              // Enter in the name saves the page, as it saved the Details form (WS-199).
              form={formId}
              value={name}
              disabled={archived}
              onChange={(event) => {
                setName(event.target.value);
              }}
              aria-invalid={nameError === null ? undefined : true}
              aria-describedby={nameError === null ? undefined : `${id}-name-error`}
              autoComplete="off"
            />
            {nameError !== null && (
              <p id={`${id}-name-error`} className="text-sm text-destructive">
                {nameError}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-description`} className="text-sm font-medium">
              {t("projects.field.description")}
            </label>
            <Textarea
              id={`${id}-description`}
              value={description}
              disabled={archived}
              onChange={(event) => {
                setDescription(event.target.value);
              }}
              aria-describedby={`${id}-description-hint`}
            />
            <p id={`${id}-description-hint`} className="text-xs text-muted-foreground">
              {t("projects.settings.details.markdown")}
            </p>
          </div>
          <div>
            <ExportProjectButton
              projectId={project.id}
              projectKey={project.key}
              announce={announce}
            />
          </div>
        </div>
      </section>
      {children}
      <DangerZone
        description={t(
          archived
            ? "projects.settings.details.unarchiveExplain"
            : "projects.settings.details.archiveExplain",
        )}
      >
        {archived ? (
          <Button
            ref={unarchiveButton}
            type="button"
            variant="outline"
            onClick={() => void archive(false)}
          >
            {t("projects.settings.details.unarchive")}
          </Button>
        ) : (
          <Button
            ref={archiveButton}
            type="button"
            variant="destructive"
            onClick={() => {
              setConfirmingArchive(true);
            }}
          >
            {t("projects.settings.details.archive")}
          </Button>
        )}
        <AlertDialog open={confirmingArchive} onOpenChange={setConfirmingArchive}>
          <AlertDialogContent
            onCloseAutoFocus={(event) => {
              // Opened without a trigger: back to "Archive project", or to "Unarchive project"
              // if the archive was answered before the dialog finished closing.
              event.preventDefault();
              (unarchiveButton.current ?? archiveButton.current)?.focus();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t("projects.settings.details.archiveConfirm", { key: project.key })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("projects.settings.details.archiveExplain")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("projects.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setConfirmingArchive(false);
                  void archive(true);
                }}
              >
                {t("projects.settings.details.archiveAction")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DangerZone>
    </>
  );
}
