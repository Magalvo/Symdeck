"use client";

import { PencilIcon, TagIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { useInterfaceLanguage } from "@/components/interface-language";
import { COLOUR_KEYS } from "@/components/labels/colours";
import { LabelChip } from "@/components/labels/label-chip";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import {
  createLabelContract,
  deleteLabelContract,
  type Label,
  LABEL_COLOURS,
  type LabelColour,
  labelNameSchema,
  listLabelsContract,
  updateLabelContract,
} from "@/lib/schemas/labels";

import { useProjectEventListener } from "./project-events";
import { useProject } from "./project-frame";

interface LabelDraft {
  name: string;
  colour: LabelColour;
}

/**
 * A project's labels (WS-108 section 5): add, rename, recolour and delete. The settings
 * page is for Managers and Admins, who all hold `labels:manage`.
 */
export function LabelsSection({
  announce,
  readOnly,
}: Readonly<{ announce: (message: string) => void; readOnly: boolean }>) {
  const id = useId();
  const { t } = useInterfaceLanguage();
  const { project } = useProject();
  const projectKey = project.key;
  const [labels, setLabels] = useState<Label[] | null>(null);
  const [failedToLoad, setFailedToLoad] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Label | null>(null);
  const [deleting, setDeleting] = useState<Label | null>(null);
  // Where the focus goes when a dialog closes: the button that opened it, or "Add label"
  // once that button is gone (WS-129 section 2). One dialog is open at a time.
  const addButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const returnFocus = useCallback(
    () => (opener.current?.isConnected === true ? opener.current : addButton.current),
    [],
  );

  const reload = useCallback(async () => {
    try {
      setLabels((await callApi(listLabelsContract, { params: { projectId: projectKey } })).items);
      setFailedToLoad(false);
    } catch {
      setFailedToLoad(true);
    }
  }, [projectKey]);

  useEffect(() => {
    let cancelled = false;
    callApi(listLabelsContract, { params: { projectId: projectKey } }).then(
      (loaded) => {
        if (!cancelled) setLabels(loaded.items);
      },
      () => {
        if (!cancelled) setFailedToLoad(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [projectKey]);

  useProjectEventListener({
    onEvent: (event) => {
      if (event.type === "label.changed") void reload();
    },
    onReconnect: () => void reload(),
  });

  /**
   * Runs an addition or an edit. A refusal the person can fix stays in the dialog; a
   * version conflict closes it, says so and reads the list again.
   */
  async function save(run: () => Promise<Label>, success: (label: Label) => string) {
    try {
      const label = await run();
      announce(success(label));
      await reload();
      return null;
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.code === "version_conflict") {
        announce(t("projects.settings.labels.conflict"));
        await reload();
        return null;
      }
      return problemSentence(failure, t, { fallback: "projects.settings.labels.saveFailed" });
    }
  }

  async function remove(label: Label) {
    try {
      await callApi(deleteLabelContract, { params: { labelId: label.id } });
      announce(t("projects.settings.labels.deleted", { name: label.name }));
    } catch (failure) {
      announce(problemSentence(failure, t, { fallback: "projects.settings.labels.deleteFailed" }));
    }
    await reload();
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-heading`} className="text-lg font-semibold">
          {t("projects.settings.labels.title")}
        </h2>
        {!readOnly && (
          <Button
            ref={addButton}
            variant="outline"
            disabled={labels === null}
            onClick={(event) => {
              opener.current = event.currentTarget;
              setAdding(true);
            }}
          >
            {t("projects.settings.labels.add")}
          </Button>
        )}
      </div>

      {failedToLoad && (
        <div className="flex items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {t("projects.settings.labels.loadFailed")}
          </p>
          <Button variant="outline" size="sm" onClick={() => void reload()}>
            {t("projects.retry")}
          </Button>
        </div>
      )}
      {labels === null && !failedToLoad && (
        <p className="text-sm text-muted-foreground">{t("projects.settings.labels.loading")}</p>
      )}
      {labels?.length === 0 && (
        <EmptyState icon={TagIcon}>{t("projects.settings.labels.empty")}</EmptyState>
      )}

      {labels !== null && labels.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("projects.settings.labels.label")}</TableHead>
              <TableHead>{t("projects.settings.labels.colour")}</TableHead>
              {!readOnly && (
                <TableHead className="w-24 text-right">{t("projects.actions")}</TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {labels.map((label) => (
              <TableRow key={label.id}>
                <TableCell className="max-w-0">
                  <LabelChip label={label} />
                </TableCell>
                <TableCell>{t(COLOUR_KEYS[label.colour])}</TableCell>
                {!readOnly && (
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("projects.settings.labels.edit", { name: label.name })}
                        onClick={(event) => {
                          opener.current = event.currentTarget;
                          setEditing(label);
                        }}
                      >
                        <PencilIcon aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t("projects.settings.labels.remove", { name: label.name })}
                        onClick={(event) => {
                          opener.current = event.currentTarget;
                          setDeleting(label);
                        }}
                      >
                        <Trash2Icon aria-hidden="true" />
                      </Button>
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {adding && (
        <LabelDialog
          onClose={() => {
            setAdding(false);
          }}
          returnFocusTo={returnFocus}
          title={t("projects.settings.labels.addTitle")}
          submitLabel={t("projects.settings.labels.add")}
          initial={{ name: "", colour: "gray" }}
          onSubmit={(draft) =>
            save(
              () =>
                callApi(createLabelContract, { params: { projectId: projectKey }, body: draft }),
              (label) => t("projects.settings.labels.added", { name: label.name }),
            )
          }
        />
      )}

      {editing !== null && (
        <LabelDialog
          onClose={() => {
            setEditing(null);
          }}
          returnFocusTo={returnFocus}
          title={t("projects.settings.labels.editTitle")}
          submitLabel={t("projects.save")}
          initial={{ name: editing.name, colour: editing.colour }}
          onSubmit={(draft) =>
            save(
              () =>
                callApi(updateLabelContract, {
                  params: { labelId: editing.id },
                  body: {
                    ...(draft.name === editing.name ? {} : { name: draft.name }),
                    ...(draft.colour === editing.colour ? {} : { colour: draft.colour }),
                    version: editing.version,
                  },
                }),
              (label) => t("projects.settings.labels.saved", { name: label.name }),
            )
          }
        />
      )}

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        {deleting !== null && (
          <AlertDialogContent
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              returnFocus()?.focus();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t("projects.settings.labels.deleteConfirm", { name: deleting.name })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("projects.settings.labels.deleteExplain")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("projects.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  const label = deleting;
                  // The row goes away: the focus goes to "Add label".
                  opener.current = addButton.current;
                  setDeleting(null);
                  void remove(label);
                }}
              >
                {t("projects.delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </section>
  );
}

/**
 * A label's name and colour, to add or to edit one. `onSubmit` answers `null` when done,
 * which closes the dialog, or a message to show in it.
 */
function LabelDialog({
  onClose,
  returnFocusTo,
  title,
  submitLabel,
  initial,
  onSubmit,
}: Readonly<{
  onClose: () => void;
  /** Where the focus goes when the dialog closes, asked at that moment (WS-129). */
  returnFocusTo: () => HTMLElement | null;
  title: string;
  submitLabel: string;
  initial: LabelDraft;
  onSubmit: (draft: LabelDraft) => Promise<string | null>;
}>) {
  const id = useId();
  const { t } = useInterfaceLanguage();
  const [name, setName] = useState(initial.name);
  const [colour, setColour] = useState<LabelColour>(initial.colour);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const unchanged = name.trim() === initial.name && colour === initial.colour;

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = labelNameSchema.safeParse(name);
    if (!parsed.success) {
      setError(
        name.trim() === ""
          ? t("projects.field.nameRequired")
          : t("projects.settings.labels.nameTooLong"),
      );
      return;
    }
    setError(null);
    setPending(true);
    try {
      const refused = await onSubmit({ name: parsed.data, colour });
      if (refused === null) onClose();
      else setError(refused);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        onCloseAutoFocus={(event) => {
          // Opened without a trigger, so Radix would move the focus to the body.
          event.preventDefault();
          returnFocusTo()?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("projects.settings.labels.dialogExplain")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-name`} className="text-sm font-medium">
              {t("projects.field.name")}
            </label>
            <Input
              id={`${id}-name`}
              value={name}
              maxLength={60}
              onChange={(event) => {
                setName(event.target.value);
              }}
              aria-invalid={error === null ? undefined : true}
              aria-describedby={error === null ? undefined : `${id}-name-error`}
              autoComplete="off"
            />
            {error !== null && (
              <p id={`${id}-name-error`} className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">
              {t("projects.settings.labels.colour")}
            </legend>
            <div className="flex flex-wrap gap-2">
              {LABEL_COLOURS.map((option) => (
                <label key={option} className="inline-flex items-center gap-1.5">
                  <input
                    type="radio"
                    name={`${id}-colour`}
                    value={option}
                    checked={colour === option}
                    aria-label={t(COLOUR_KEYS[option])}
                    onChange={() => {
                      setColour(option);
                    }}
                    className="size-4"
                  />
                  <LabelChip label={{ name: t(COLOUR_KEYS[option]), colour: option }} />
                </label>
              ))}
            </div>
          </fieldset>
          <DialogFooter>
            <Button type="submit" disabled={pending || unchanged}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
