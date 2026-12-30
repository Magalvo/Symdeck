"use client";

import { type RefObject, useState } from "react";

import { useInterfaceLanguage } from "@/components/interface-language";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiFailure, callApi } from "@/lib/api-client";
import type { MessageKey } from "@/lib/i18n";
import { createEpicContract, type CreateEpicRequest, type Epic } from "@/lib/schemas/epics";

import {
  checkEpic,
  type EpicDraft,
  type EpicErrors,
  epicErrorsFrom,
  EpicFields,
} from "./epic-fields";

const EMPTY: EpicDraft = { title: "", description: "", startDate: "", targetDate: "" };

/**
 * "New epic" (WS-039 section 4): only the fields given are sent. The page holds the button,
 * which moves when the list stops being empty: the dialog stays, and gives the focus back to
 * wherever the button is then (WS-250 section 2).
 */
export function NewEpicDialog({
  projectKey,
  open,
  onOpenChange,
  opener,
  onCreated,
  onFailure,
}: Readonly<{
  projectKey: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opener: RefObject<HTMLButtonElement | null>;
  onCreated: (epic: Epic) => void;
  onFailure: (failure: unknown, fallback: MessageKey) => void;
}>) {
  const { t } = useInterfaceLanguage();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("epics.new.open")}</DialogTitle>
          <DialogDescription>{t("epics.new.description")}</DialogDescription>
        </DialogHeader>
        <NewEpicForm
          projectKey={projectKey}
          onClose={() => {
            onOpenChange(false);
          }}
          onCreated={onCreated}
          onFailure={onFailure}
        />
      </DialogContent>
    </Dialog>
  );
}

/** The dialog's form, mounted with it, so each opening starts empty. */
function NewEpicForm({
  projectKey,
  onClose,
  onCreated,
  onFailure,
}: Readonly<{
  projectKey: string;
  onClose: () => void;
  onCreated: (epic: Epic) => void;
  onFailure: (failure: unknown, fallback: MessageKey) => void;
}>) {
  const { t } = useInterfaceLanguage();
  const [draft, setDraft] = useState<EpicDraft>(EMPTY);
  const [errors, setErrors] = useState<EpicErrors>({});
  const [pending, setPending] = useState(false);

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = checkEpic(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const body: CreateEpicRequest = { title: draft.title.trim() };
    if (draft.description !== "") body.description = draft.description;
    if (draft.startDate !== "") body.startDate = draft.startDate;
    if (draft.targetDate !== "") body.targetDate = draft.targetDate;
    setPending(true);
    try {
      const created = await callApi(createEpicContract, {
        params: { projectId: projectKey },
        body,
      });
      onClose();
      onCreated(created);
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.errors.length > 0) {
        setErrors(epicErrorsFrom(failure.errors));
        return;
      }
      if (failure instanceof ApiFailure && failure.code === "project_archived") onClose();
      onFailure(failure, "epics.createFailed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
      <EpicFields draft={draft} errors={errors} onChange={setDraft} />
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {t("epics.new.submit")}
        </Button>
      </DialogFooter>
    </form>
  );
}
