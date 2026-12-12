"use client";

import { useEffect, useId, useRef, useState } from "react";

import { FieldHelp } from "@/components/field-help/field-help";
import type { HelpField } from "@/components/field-help/texts";
import { useInterfaceLanguage } from "@/components/interface-language";
import { localDate } from "@/components/task/due-date";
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
import { Textarea } from "@/components/ui/textarea";
import { ApiFailure, callApi, conflictCurrent, everyPage } from "@/lib/api-client";
import type { MessageKey } from "@/lib/i18n";
import { problemSentenceKey } from "@/lib/i18n/problem-sentence";
import {
  createSprintContract,
  listSprintsContract,
  type Sprint,
  updateSprintContract,
  type UpdateSprintRequest,
} from "@/lib/schemas/sprints";

import { defaultEndDate, newSprintDefaults } from "./dates";

type Field = "name" | "goal" | "startDate" | "endDate";

const FIELDS: readonly Field[] = ["name", "goal", "startDate", "endDate"];

const LABELS: Record<Field, MessageKey> = {
  name: "sprints.field.name",
  goal: "sprints.field.goal",
  startDate: "sprints.field.startDate",
  endDate: "sprints.field.endDate",
};

/** The help next to each field but the name (WS-151). */
const HELP: Record<Exclude<Field, "name">, HelpField> = {
  goal: "sprintGoal",
  startDate: "sprintStart",
  endDate: "sprintEnd",
};

type Values = Record<Field, string>;

function valuesOf(sprint: Sprint): Values {
  return {
    name: sprint.name,
    goal: sprint.goal,
    startDate: sprint.startDate,
    endDate: sprint.endDate,
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A new sprint's defaults fill only the fields still empty, so what the person typed before
 * they arrived stays; a typed start date ends 14 days later (WS-237).
 */
function withDefaults(
  current: Values,
  proposed: Pick<Values, "name" | "startDate" | "endDate">,
): Values {
  const typedStart = current.startDate !== "";
  const proposedEnd = typedStart ? defaultEndDate(current.startDate) : proposed.endDate;
  return {
    ...current,
    name: current.name === "" ? proposed.name : current.name,
    startDate: typedStart ? current.startDate : proposed.startDate,
    endDate: current.endDate === "" ? proposedEnd : current.endDate,
  };
}

/**
 * The page's sentence for a `400` at a field (WT-22 decision 7), never the wire's
 * `message`. An end date is refused either for not being a date or for being before the
 * start date: the values in the form tell which.
 */
function fieldErrorKey(field: Field, values: Values): MessageKey {
  if (field === "name") return "sprints.fieldError.nameTooLong";
  if (field === "goal") return "sprints.fieldError.goalTooLong";
  const { startDate, endDate } = values;
  if (field === "endDate" && DATE.test(startDate) && DATE.test(endDate) && endDate < startDate) {
    return "sprints.fieldError.endBeforeStart";
  }
  return "sprints.fieldError.date";
}

/**
 * Creates a sprint, or edits a planned or active one (WS-144 section 6): its name, goal and
 * dates, with each field's `400` under it. A new sprint starts as "Sprint N", the day after
 * the latest sprint ends, for 14 days (question 3); when the sprints cannot be read it says
 * so with Retry and proposes nothing (WS-237). An edit sends what changed with the
 * version; a conflict shows the other person's version.
 */
export function SprintDialog({
  projectKey,
  sprint,
  returnFocusTo,
  onOpenChange,
  onSaved,
}: Readonly<{
  projectKey: string;
  /** The sprint to edit; `null` to create one. */
  sprint: Sprint | null;
  /** Without a dialog trigger, the element that gets the focus back on close. */
  returnFocusTo: HTMLElement | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (sprint: Sprint) => void;
}>) {
  const { t } = useInterfaceLanguage();
  const id = useId();
  const [basedOn, setBasedOn] = useState<Sprint | null>(sprint);
  const [values, setValues] = useState<Values>(
    sprint === null ? { name: "", goal: "", startDate: "", endDate: "" } : valuesOf(sprint),
  );
  // A new sprint's defaults: read, then proposed; or not read, and nothing proposed (WS-237).
  const [defaults, setDefaults] = useState<"loading" | "ready" | "failed">(
    sprint === null ? "loading" : "ready",
  );
  // Each Retry of a failed read reads again; the notice stays until a read answers.
  const [attempt, setAttempt] = useState(0);
  const notice = useRef<HTMLDivElement>(null);
  // Keys, not sentences, so an error already shown follows a switch of language.
  const [errors, setErrors] = useState<Partial<Record<Field, MessageKey>>>({});
  const [error, setError] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);

  // A new sprint's defaults, from every sprint of the project.
  useEffect(() => {
    if (sprint !== null) return;
    let cancelled = false;
    const today = localDate(new Date());
    everyPage(listSprintsContract, { params: { projectId: projectKey } }).then(
      (sprints) => {
        if (cancelled) return;
        setValues((current) => withDefaults(current, newSprintDefaults(sprints, today)));
        // The notice goes away: its Retry hands the focus to the name.
        if (notice.current?.contains(document.activeElement)) {
          document.getElementById(`${id}-name`)?.focus();
        }
        setDefaults("ready");
      },
      () => {
        if (!cancelled) setDefaults("failed");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [projectKey, sprint, attempt, id]);

  function set(field: Field, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function save(): Promise<Sprint | null> {
    if (basedOn === null) {
      return callApi(createSprintContract, {
        params: { projectId: projectKey },
        body: {
          name: values.name,
          ...(values.goal === "" ? {} : { goal: values.goal }),
          startDate: values.startDate,
          endDate: values.endDate,
        },
      });
    }
    const changes: Omit<UpdateSprintRequest, "version"> = {};
    const held = valuesOf(basedOn);
    for (const field of FIELDS) {
      if (values[field] !== held[field]) changes[field] = values[field];
    }
    if (Object.keys(changes).length === 0) return null;
    return callApi(updateSprintContract, {
      params: { sprintId: basedOn.id },
      body: { ...changes, version: basedOn.version },
    });
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (values.name.trim() === "") {
      setErrors({ name: "sprints.fieldError.nameRequired" });
      return;
    }
    setErrors({});
    setError(null);
    setPending(true);
    try {
      const saved = await save();
      if (saved !== null) onSaved(saved);
      onOpenChange(false);
    } catch (failure) {
      // Only a change can conflict: a new sprint has no version.
      const current = conflictCurrent(updateSprintContract, failure);
      if (current !== null) {
        setBasedOn(current);
        setValues(valuesOf(current));
        setError("sprints.dialog.conflict");
        return;
      }
      const atFields: Partial<Record<Field, MessageKey>> = {};
      if (failure instanceof ApiFailure) {
        for (const item of failure.errors) {
          const field = FIELDS.find((name) => name === item.path);
          if (field !== undefined) atFields[field] ??= fieldErrorKey(field, values);
        }
      }
      if (Object.keys(atFields).length > 0) {
        setErrors(atFields);
      } else {
        setError(
          problemSentenceKey(failure, {
            fallback: "sprints.failed.save",
            overrides: {
              sprint_completed: "sprints.failed.completed",
              not_found: "sprints.failed.thisDeleted",
            },
          }),
        );
      }
    } finally {
      setPending(false);
    }
  }

  function field(name: Field) {
    const fieldError = errors[name];
    const errorId = `${id}-${name}-error`;
    const common = {
      id: `${id}-${name}`,
      value: values[name],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        set(name, event.target.value);
      },
      "aria-invalid": fieldError === undefined ? undefined : true,
      "aria-describedby": fieldError === undefined ? undefined : errorId,
    };
    return (
      <div className="grid gap-1.5">
        <div className="flex items-center gap-1">
          <label htmlFor={`${id}-${name}`} className="text-sm font-medium">
            {t(LABELS[name])}
          </label>
          {name !== "name" && <FieldHelp field={HELP[name]} />}
        </div>
        {name === "goal" ? (
          <Textarea {...common} />
        ) : (
          <Input
            {...common}
            type={name === "name" ? "text" : "date"}
            autoComplete="off"
            required={name !== "name" ? true : undefined}
          />
        )}
        {fieldError !== undefined && (
          <p id={errorId} className="text-sm text-destructive">
            {t(fieldError)}
          </p>
        )}
      </div>
    );
  }

  const title =
    sprint === null
      ? t("sprints.dialog.createTitle")
      : t("sprints.dialog.editTitle", { name: sprint.name });
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {sprint === null ? t("sprints.dialog.createHint") : t("sprints.dialog.editHint")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
          {defaults === "failed" && (
            <div ref={notice} className="flex items-center gap-2">
              <p role="alert" className="text-sm text-destructive">
                {t("sprints.dialog.defaultsFailed")}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setAttempt((count) => count + 1);
                }}
              >
                {t("board.retry")}
              </Button>
            </div>
          )}
          {field("name")}
          {field("goal")}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("startDate")}
            {field("endDate")}
          </div>
          {error !== null && (
            <p role="alert" className="text-sm text-destructive">
              {t(error)}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending || defaults === "loading"}>
              {sprint === null ? t("sprints.create") : t("sprints.dialog.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
