"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { AccountName } from "@/components/account-name";
import { TYPE_KEYS } from "@/components/board/task-card";
import { FieldHelp } from "@/components/field-help/field-help";
import { FieldSelect } from "@/components/field-select";
import { useInterfaceLanguage } from "@/components/interface-language";
import { LabelChips } from "@/components/labels/label-chip";
import { LabelPicker } from "@/components/labels/label-picker";
import { Markdown } from "@/components/markdown";
import { MarkdownEditor } from "@/components/markdown-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToday } from "@/hooks/use-today";
import { ApiFailure, callApi, conflictCurrent } from "@/lib/api-client";
import { formatTimestamp, type InterfaceLanguage, type MessageKey, type T } from "@/lib/i18n";
import { SEVERITIES, type Severity } from "@/lib/schemas/bug-reports";
import type { Column } from "@/lib/schemas/columns";
import type { Epic } from "@/lib/schemas/epics";
import type { Label } from "@/lib/schemas/labels";
import type { Person } from "@/lib/schemas/people";
import type { Sprint, SprintRef, SprintState } from "@/lib/schemas/sprints";
import {
  PRIORITIES,
  type Priority,
  STORY_POINTS_MAX,
  STORY_POINTS_STEP,
  type Task,
  taskTitleSchema,
  type TaskType,
  taskTypeSchema,
  updateTaskContract,
  type UpdateTaskRequest,
} from "@/lib/schemas/tasks";
import type { TeamSummary } from "@/lib/schemas/teams";

import { SEVERITY_KEYS } from "./bug-labels";
import { isOverdue } from "./due-date";
import { ParentField } from "./parent-field";
import { PersonField, personLabel } from "./person-field";
import { DueDateText, PRIORITY_KEYS, PriorityIcon } from "./task-meta";

/** A sprint's state in the catalog, as the task page writes it beside its name. */
const SPRINT_STATE_KEYS: Record<SprintState, MessageKey> = {
  planned: "taskPage.sprintState.planned",
  active: "taskPage.sprintState.active",
  completed: "taskPage.sprintState.completed",
};

/**
 * The catalog sentence for a field error from the API (WT-22 decision 7): one per field,
 * never the wire's `message`. An empty title is caught before the request.
 */
const FIELD_ERROR_KEYS: Readonly<Record<string, MessageKey>> = {
  title: "taskPage.fieldError.titleTooLong",
  description: "taskPage.fieldError.descriptionTooLong",
  severity: "taskPage.fieldError.severity",
  priority: "taskPage.fieldError.priority",
  dueDate: "taskPage.fieldError.dueDate",
  storyPoints: "taskPage.fieldError.storyPoints",
  labelIds: "taskPage.fieldError.labelIds",
};

/** A field error's sentence in the page's language; the points' bounds as its numbers. */
function fieldErrorText(t: T, language: InterfaceLanguage, key: MessageKey): string {
  if (key !== "taskPage.fieldError.storyPoints") return t(key);
  const number = new Intl.NumberFormat(language);
  return t(key, { max: number.format(STORY_POINTS_MAX), step: number.format(STORY_POINTS_STEP) });
}

/** A sprint's name, then its state in muted text (WS-143 section 2). */
function SprintName({ sprint }: Readonly<{ sprint: SprintRef }>) {
  const { t } = useInterfaceLanguage();
  return (
    <>
      {sprint.name}{" "}
      <span className="text-muted-foreground">{t(SPRINT_STATE_KEYS[sprint.state])}</span>
    </>
  );
}

function Row({ term, children }: Readonly<{ term: string; children: React.ReactNode }>) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

interface Draft {
  title: string;
  type: TaskType;
  /** Shown and sent only while the type is `bug` (WS-091 section 3). */
  severity: Severity | null;
  description: string;
  teamId: string;
  assignee: Person | null;
  epicId: string;
  priority: Priority;
  /** `""` for none, as a date input holds it (WS-110 section 4). */
  dueDate: string;
  /** `""` for none, as a number input holds it (WS-139 section 6). */
  storyPoints: string;
  /** The chosen labels, in the order they were chosen (WS-108 section 3). */
  labelIds: string[];
}

/** Two sets of label ids are the same whatever their order. */
function sameIds(a: readonly string[], b: readonly string[]): boolean {
  const set = new Set(a);
  return a.length === b.length && b.every((each) => set.has(each));
}

/** A draft value as compared between versions: label ids as a set, the rest as they are. */
function sameValue(a: Draft[keyof Draft], b: Draft[keyof Draft]): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return sameIds(a, b);
  return a === b;
}

function draftOf(task: Task): Draft {
  return {
    title: task.title,
    type: task.type,
    severity: task.severity,
    description: task.description,
    teamId: task.assigneeTeam?.id ?? "",
    assignee: task.assignee,
    epicId: task.epic?.id ?? "",
    priority: task.priority,
    dueDate: task.dueDate ?? "",
    storyPoints: task.storyPoints === null ? "" : String(task.storyPoints),
    labelIds: task.labels.map((label) => label.id),
  };
}

/** Only what changed, as the update request expects it. */
function changesOf(task: Task, draft: Draft): Omit<UpdateTaskRequest, "version"> {
  const changes: Omit<UpdateTaskRequest, "version"> = {};
  if (draft.title !== task.title) changes.title = draft.title;
  if (draft.type !== task.type) changes.type = draft.type;
  // The server clears a severity when the type leaves `bug` (WS-088 section 2).
  if (draft.type === "bug" && draft.severity !== task.severity) changes.severity = draft.severity;
  if (draft.description !== task.description) changes.description = draft.description;
  if (draft.teamId !== (task.assigneeTeam?.id ?? "")) {
    changes.assigneeTeamId = draft.teamId === "" ? null : draft.teamId;
  }
  if ((draft.assignee?.id ?? null) !== (task.assignee?.id ?? null)) {
    changes.assigneeAccountId = draft.assignee?.id ?? null;
  }
  if (draft.epicId !== (task.epic?.id ?? "")) {
    changes.epicId = draft.epicId === "" ? null : draft.epicId;
  }
  if (draft.priority !== task.priority) changes.priority = draft.priority;
  // An emptied date clears it: `null` (WS-102 section 4).
  if (draft.dueDate !== (task.dueDate ?? "")) {
    changes.dueDate = draft.dueDate === "" ? null : draft.dueDate;
  }
  // Emptied points clear them: `null` (WS-139 section 6).
  const points = draft.storyPoints === "" ? null : Number(draft.storyPoints);
  if (points !== task.storyPoints) changes.storyPoints = points;
  // Only when the set changed, so a save of other fields needs no labels:write (WS-108).
  if (
    !sameIds(
      draft.labelIds,
      task.labels.map((label) => label.id),
    )
  ) {
    changes.labelIds = draft.labelIds;
  }
  return changes;
}

export interface DetailsProps {
  task: Task;
  columns: readonly Column[];
  teams: readonly TeamSummary[];
  epics: readonly Epic[];
  /** The project's labels, for the picker (WS-108 section 3). */
  labels: readonly Label[];
  projectKey: string;
  canWriteLabels: boolean;
  onLabelCreated: (label: Label) => void;
  reloadLabels: () => Promise<readonly Label[]>;
  editable: boolean;
  busy: boolean;
  /** How many conflicts the screen has shown: a new one starts the form again. */
  conflicts: number;
  /** Runs a write; the detail shows its outcome. */
  onSaved: (task: Task, message: string) => void;
  onConflict: (current: Task) => void;
  onFailure: (failure: unknown, fallback: MessageKey) => void;
  /** A column, or `null` for the backlog (WS-109 section 5). */
  onMove: (columnId: string | null) => void;
  /** Whether the project works in sprints: the "Sprint" field shows only then (WS-143). */
  sprintsEnabled: boolean;
  /** The active and planned sprints the select offers, by start date. */
  sprints: readonly Sprint[];
  /** A sprint, or `null` for none: sent at once, as a move is (WS-143 section 2). */
  onSprint: (sprintId: string | null) => void;
  setBusy: (busy: boolean) => void;
  /**
   * The version a save is based on, when it is not the task's: the version the viewer
   * started editing from, after someone else changed the task (WS-049 section 3).
   */
  saveVersion?: number | null;
  /** Whether the form has unsaved edits. */
  onDirtyChange?: (dirty: boolean) => void;
  /** What follows the description in the main column: sub-tasks, links, activity (WS-156). */
  rest?: ReactNode;
}

/** The two parts of the details, which the layout places (WS-156 section 1). */
interface Parts {
  content: ReactNode;
  properties: ReactNode;
}

/**
 * The task's fields (WS-038 section 2). Editable: one form saved with one `PATCH` carrying
 * only the changed fields and the `version`, plus the column select, which moves at once.
 * Otherwise the same values as text.
 */
export function DetailsSection(props: Readonly<DetailsProps>) {
  const id = useId();
  const { language, t } = useInterfaceLanguage();
  const { task, columns, editable } = props;
  const column = columns.find((item) => item.id === task.columnId);
  const today = useToday();
  // A backlog task has no column, so it is never done (WT-07 decision 7).
  const overdue = isOverdue(task.dueDate, column?.category === "done", today);

  const parent = (
    <ParentField
      task={task}
      projectKey={props.projectKey}
      editable={editable}
      busy={props.busy}
      setBusy={props.setBusy}
      onSaved={props.onSaved}
      onConflict={props.onConflict}
      onFailure={props.onFailure}
    />
  );

  /** The content and the properties, as two items of the section's grid (WS-156). */
  function frame({ content, properties }: Parts) {
    return (
      <>
        <div className="grid min-w-0 gap-4 @3xl:col-start-1 @3xl:row-start-1">{content}</div>
        <aside
          aria-label={t("taskPage.properties")}
          className="grid min-w-0 gap-4 self-start rounded-xl border bg-card p-4 @3xl:col-start-2 @3xl:row-span-2 @3xl:row-start-1"
        >
          {parent}
          {properties}
        </aside>
      </>
    );
  }

  /** The values as text, for a Viewer, an archived project or a deleted task. */
  function readOnly() {
    return frame({
      content:
        task.description.trim() === "" ? (
          <p className="text-sm text-muted-foreground">{t("taskPage.noDescription")}</p>
        ) : (
          <Markdown>{task.description}</Markdown>
        ),
      properties: (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <Row term={t("taskPage.field.type")}>
            <Badge variant="outline">{t(TYPE_KEYS[task.type])}</Badge>
          </Row>
          {task.type === "bug" && (
            <Row term={t("taskPage.field.severity")}>
              {task.severity === null
                ? t("taskPage.value.noSeverity")
                : t(SEVERITY_KEYS[task.severity])}
            </Row>
          )}
          <Row term={t("taskPage.field.column")}>
            {task.columnId === null
              ? t("taskPage.value.inBacklog")
              : (column?.name ?? t("taskPage.value.unknownColumn"))}
          </Row>
          <Row term={t("taskPage.field.team")}>
            {task.assigneeTeam?.name ?? t("taskPage.value.noTeam")}
          </Row>
          <Row term={t("taskPage.field.person")}>
            {task.assignee === null ? t("taskPage.value.noOne") : personLabel(t, task.assignee)}
          </Row>
          <Row term={t("taskPage.field.epic")}>
            {task.epic?.title ?? t("taskPage.value.noEpic")}
          </Row>
          {props.sprintsEnabled && (
            <Row term={t("taskPage.field.sprint")}>
              {task.sprint === null ? (
                t("taskPage.value.noSprint")
              ) : (
                <SprintName sprint={task.sprint} />
              )}
            </Row>
          )}
          <Row term={t("taskPage.field.priority")}>
            <span className="inline-flex items-center gap-1.5">
              <PriorityIcon priority={task.priority} />
              {t(PRIORITY_KEYS[task.priority])}
            </span>
          </Row>
          <Row term={t("taskPage.field.dueDate")}>
            {task.dueDate === null ? (
              t("taskPage.value.noDueDate")
            ) : (
              <DueDateText dueDate={task.dueDate} overdue={overdue} />
            )}
          </Row>
          <Row term={t("taskPage.field.storyPoints")}>
            {task.storyPoints === null
              ? t("taskPage.value.noStoryPoints")
              : new Intl.NumberFormat(language).format(task.storyPoints)}
          </Row>
          <Row term={t("taskPage.field.labels")}>
            {task.labels.length === 0 ? (
              t("taskPage.value.noLabels")
            ) : (
              <LabelChips labels={task.labels} />
            )}
          </Row>
          <Row term={t("taskPage.field.reporter")}>
            <AccountName account={task.reporter} />
          </Row>
          <Row term={t("taskPage.field.created")}>{formatTimestamp(language, task.createdAt)}</Row>
          <Row term={t("taskPage.field.updated")}>{formatTimestamp(language, task.updatedAt)}</Row>
        </dl>
      ),
    });
  }

  /*
   * Content, properties, then the rest, in this DOM order at every width. On a wide
   * container the properties take a second column beside both and stay in view: the
   * section is a subgrid of the outer grid, so the rest sits under the content without
   * entering the "Details" region (WS-156 section 1).
   */
  return (
    <div className="grid min-w-0 gap-5 @3xl:grid-cols-[minmax(0,1fr)_17rem] @3xl:grid-rows-[auto_1fr] @3xl:gap-x-8">
      <section
        aria-labelledby={`${id}-heading`}
        className="grid min-w-0 gap-5 @3xl:col-span-2 @3xl:col-start-1 @3xl:row-span-2 @3xl:row-start-1 @3xl:grid-cols-subgrid @3xl:grid-rows-subgrid"
      >
        <h3 id={`${id}-heading`} className="sr-only">
          {t("taskPage.details")}
        </h3>
        {editable ? <DetailsForm {...props} frame={frame} /> : readOnly()}
      </section>
      {props.rest !== undefined && (
        <div className="grid min-w-0 gap-5 self-start @3xl:col-start-1 @3xl:row-start-2">
          {props.rest}
        </div>
      )}
    </div>
  );
}

function DetailsForm({
  task,
  columns,
  teams,
  epics,
  labels,
  projectKey,
  canWriteLabels,
  onLabelCreated,
  reloadLabels,
  busy,
  conflicts,
  onSaved,
  onConflict,
  onFailure,
  onMove,
  sprintsEnabled,
  sprints,
  onSprint,
  setBusy,
  saveVersion = null,
  onDirtyChange,
  frame,
}: Readonly<DetailsProps & { frame: (parts: Parts) => ReactNode }>) {
  const id = useId();
  const { language, t } = useInterfaceLanguage();
  const formId = `${id}-form`;
  const dueDateInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft>(() => draftOf(task));
  // Each field's error as a catalog key, so it follows a switch of language.
  const [errors, setErrors] = useState<Record<string, MessageKey>>({});
  // A new version of the task. After a conflict the form starts again from what the
  // server holds; after a save or a move, edits not saved yet are kept and every other field
  // takes the new value. The form stays mounted, so the keyboard focus stays where it was.
  const [basedOn, setBasedOn] = useState({ task, conflicts });
  if (basedOn.task !== task || basedOn.conflicts !== conflicts) {
    const fresh = draftOf(task);
    if (basedOn.conflicts === conflicts) {
      const before = draftOf(basedOn.task);
      for (const key of Object.keys(fresh) as (keyof Draft)[]) {
        if (!sameValue(draft[key], before[key])) Object.assign(fresh, { [key]: draft[key] });
      }
    }
    setBasedOn({ task, conflicts });
    setDraft(fresh);
    setErrors({});
  }
  const changes = changesOf(task, draft);
  const changed = Object.keys(changes).length > 0;

  useEffect(() => {
    onDirtyChange?.(changed);
  }, [changed, onDirtyChange]);
  useEffect(
    () => () => {
      onDirtyChange?.(false);
    },
    [onDirtyChange],
  );

  function set<Key extends keyof Draft>(key: Key, value: Draft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  const ownEpicMissing = task.epic !== null && !epics.some((epic) => epic.id === task.epic?.id);

  async function save(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taskTitleSchema.safeParse(draft.title).success) {
      setErrors({
        title:
          draft.title.trim() === ""
            ? "taskPage.fieldError.titleRequired"
            : "taskPage.fieldError.titleTooLong",
      });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      onSaved(
        await callApi(updateTaskContract, {
          params: { taskId: task.key },
          body: { ...changes, version: saveVersion ?? task.version },
        }),
        t("taskPage.status.saved"),
      );
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.code === "version_conflict") {
        const current = conflictCurrent(updateTaskContract, failure);
        if (current !== null) {
          onConflict(current);
          return;
        }
      }
      if (failure instanceof ApiFailure && failure.errors.length > 0) {
        setErrors(
          Object.fromEntries(
            failure.errors.map((error) => [
              error.path,
              FIELD_ERROR_KEYS[error.path] ?? "taskPage.fieldError.other",
            ]),
          ),
        );
      }
      onFailure(failure, "taskPage.failed.save");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Enter in a field that sits outside the form, joined to it by `form`, saves as it did
   * inside it: browsers do, but not every one finds a submit button outside the form.
   */
  function submitOnEnter(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  function described(field: string) {
    return errors[field] === undefined
      ? {}
      : { "aria-invalid": true, "aria-describedby": `${id}-${field}-error` };
  }

  /** The sentence of a field's error, or null. */
  function errorOf(field: string): string | null {
    const key = errors[field];
    return key === undefined ? null : fieldErrorText(t, language, key);
  }

  function errorText(field: string) {
    const message = errorOf(field);
    return message === null ? null : (
      <p id={`${id}-${field}-error`} className="text-sm text-destructive">
        {message}
      </p>
    );
  }

  return frame({
    content: (
      <form
        id={formId}
        onSubmit={(event) => void save(event)}
        className="grid min-w-0 gap-4"
        noValidate
      >
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor={`${id}-title`} className="text-sm font-medium">
            {t("taskPage.field.title")}
          </label>
          <Input
            id={`${id}-title`}
            value={draft.title}
            autoComplete="off"
            onChange={(event) => {
              set("title", event.target.value);
            }}
            {...described("title")}
          />
          {errorText("title")}
        </div>
        <MarkdownEditor
          label={t("taskPage.field.description")}
          value={draft.description}
          error={errorOf("description")}
          onChange={(value) => {
            set("description", value);
          }}
        />
      </form>
    ),
    properties: (
      <>
        <div className="grid gap-4 @md:grid-cols-2 @3xl:grid-cols-1">
          <div className="grid min-w-0 gap-1.5">
            <div className="flex items-center gap-1">
              <label htmlFor={`${id}-type`} className="text-sm font-medium">
                {t("taskPage.field.type")}
              </label>
              <FieldHelp field="taskType" />
            </div>
            <FieldSelect
              id={`${id}-type`}
              value={draft.type}
              options={taskTypeSchema.options.map((type) => ({
                value: type,
                label: t(TYPE_KEYS[type]),
              }))}
              onChange={(value) => {
                set("type", value);
              }}
            />
          </div>
          {draft.type === "bug" && (
            <div className="grid min-w-0 gap-1.5">
              <div className="flex items-center gap-1">
                <label htmlFor={`${id}-severity`} className="text-sm font-medium">
                  {t("taskPage.field.severity")}
                </label>
                <FieldHelp field="severity" />
              </div>
              <FieldSelect<Severity | null>
                id={`${id}-severity`}
                value={draft.severity}
                options={[
                  { value: null, label: t("taskPage.option.noSeverity") },
                  ...SEVERITIES.map((severity) => ({
                    value: severity,
                    label: t(SEVERITY_KEYS[severity]),
                  })),
                ]}
                onChange={(value) => {
                  set("severity", value);
                }}
                {...described("severity")}
              />
              {errorText("severity")}
            </div>
          )}
          <div className="grid min-w-0 gap-1.5">
            <label htmlFor={`${id}-column`} className="text-sm font-medium">
              {t("taskPage.field.column")}
            </label>
            <FieldSelect<string | null>
              id={`${id}-column`}
              value={task.columnId}
              disabled={busy}
              // The backlog first, then the board's columns (WS-109 section 5).
              options={[
                { value: null, label: t("taskPage.option.backlog") },
                ...columns.map((column) => ({ value: column.id, label: column.name })),
              ]}
              onChange={onMove}
            />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <div className="flex items-center gap-1">
              <label htmlFor={`${id}-team`} className="text-sm font-medium">
                {t("taskPage.field.team")}
              </label>
              <FieldHelp field="team" />
            </div>
            <FieldSelect<string | null>
              id={`${id}-team`}
              value={draft.teamId === "" ? null : draft.teamId}
              options={[
                { value: null, label: t("taskPage.value.noTeam") },
                ...teams.map((team) => ({ value: team.id, label: team.name })),
              ]}
              onChange={(value) => {
                set("teamId", value ?? "");
              }}
            />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <div className="flex items-center gap-1">
              <label htmlFor={`${id}-epic`} className="text-sm font-medium">
                {t("taskPage.field.epic")}
              </label>
              <FieldHelp field="epic" />
            </div>
            <FieldSelect<string | null>
              id={`${id}-epic`}
              value={draft.epicId === "" ? null : draft.epicId}
              // A sub-task's epic is its parent's (WT-09 decision 2, WS-135 section 3).
              disabled={task.parent !== null}
              aria-describedby={task.parent !== null ? `${id}-epic-note` : undefined}
              options={[
                { value: null, label: t("taskPage.value.noEpic") },
                ...epics.map((epic) => ({ value: epic.id, label: epic.title })),
                ...(ownEpicMissing && task.epic !== null
                  ? [
                      {
                        value: task.epic.id,
                        label: t("taskPage.option.closedEpic", { title: task.epic.title }),
                      },
                    ]
                  : []),
              ]}
              onChange={(value) => {
                set("epicId", value ?? "");
              }}
            />
            {task.parent !== null && (
              <p id={`${id}-epic-note`} className="text-xs text-muted-foreground">
                {t("taskPage.note.epicFollowsParent")}
              </p>
            )}
          </div>
          {sprintsEnabled && (
            <SprintField
              id={`${id}-sprint`}
              task={task}
              sprints={sprints}
              busy={busy}
              onSprint={onSprint}
            />
          )}
          <div className="grid min-w-0 gap-1.5">
            <div className="flex items-center gap-1">
              <label htmlFor={`${id}-priority`} className="text-sm font-medium">
                {t("taskPage.field.priority")}
              </label>
              <FieldHelp field="priority" />
            </div>
            <FieldSelect
              id={`${id}-priority`}
              value={draft.priority}
              options={PRIORITIES.map((priority) => ({
                value: priority,
                label: t(PRIORITY_KEYS[priority]),
              }))}
              onChange={(value) => {
                set("priority", value);
              }}
              {...described("priority")}
            />
            {errorText("priority")}
          </div>
          <div className="grid min-w-0 gap-1.5">
            <div className="flex items-center gap-1">
              <label htmlFor={`${id}-due-date`} className="text-sm font-medium">
                {t("taskPage.field.dueDate")}
              </label>
              <FieldHelp field="dueDate" />
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <Input
                ref={dueDateInput}
                id={`${id}-due-date`}
                type="date"
                form={formId}
                onKeyDown={submitOnEnter}
                value={draft.dueDate}
                className="min-w-0"
                onChange={(event) => {
                  set("dueDate", event.target.value);
                }}
                {...described("dueDate")}
              />
              {draft.dueDate !== "" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    set("dueDate", "");
                    dueDateInput.current?.focus();
                  }}
                >
                  {/* The visible text starts the name (WCAG 2.5.3). */}
                  {t("taskPage.clear")}{" "}
                  <span className="sr-only">{t("taskPage.clearDueDate")}</span>
                </Button>
              )}
            </div>
            {errorText("dueDate")}
          </div>
          <div className="grid min-w-0 gap-1.5">
            <div className="flex items-center gap-1">
              <label htmlFor={`${id}-story-points`} className="text-sm font-medium">
                {t("taskPage.field.storyPoints")}
              </label>
              <FieldHelp field="storyPoints" />
            </div>
            <Input
              id={`${id}-story-points`}
              type="number"
              form={formId}
              onKeyDown={submitOnEnter}
              inputMode="decimal"
              min={0}
              max={STORY_POINTS_MAX}
              step={STORY_POINTS_STEP}
              value={draft.storyPoints}
              className="min-w-0"
              onChange={(event) => {
                set("storyPoints", event.target.value);
              }}
              {...described("storyPoints")}
            />
            {errorText("storyPoints")}
          </div>
          <div className="@md:col-span-2 @3xl:col-span-1">
            <LabelPicker
              projectKey={projectKey}
              labels={labels}
              held={task.labels}
              value={draft.labelIds}
              onChange={(ids) => {
                set("labelIds", ids);
              }}
              canCreate={canWriteLabels}
              onCreated={onLabelCreated}
              reloadLabels={reloadLabels}
              disabled={busy}
              error={errorOf("labelIds")}
            />
          </div>
          <div className="@md:col-span-2 @3xl:col-span-1">
            <PersonField
              value={draft.assignee}
              disabled={busy}
              onChange={(person) => {
                set("assignee", person);
              }}
            />
          </div>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <Row term={t("taskPage.field.reporter")}>
            <AccountName account={task.reporter} />
          </Row>
          <Row term={t("taskPage.field.created")}>{formatTimestamp(language, task.createdAt)}</Row>
          <Row term={t("taskPage.field.updated")}>{formatTimestamp(language, task.updatedAt)}</Row>
        </dl>
        {/* Outside the form, joined to it by its id; pinned to the foot of the screen while the panel is on it (WS-156). */}
        <div className="sticky bottom-0 -mx-4 -mb-4 rounded-b-xl border-t bg-card px-4 py-3">
          <Button type="submit" form={formId} disabled={!changed || busy}>
            {t("taskPage.save")}
          </Button>
        </div>
      </>
    ),
  });
}

/**
 * The task's sprint, in a project with sprints (WS-143 section 2): a select of "No sprint",
 * the active and the planned sprints; disabled for a sub-task, which follows its parent;
 * text for a task of a completed sprint, which only a move takes out of the record.
 */
function SprintField({
  id,
  task,
  sprints,
  busy,
  onSprint,
}: Readonly<{
  id: string;
  task: Task;
  sprints: readonly Sprint[];
  busy: boolean;
  onSprint: (sprintId: string | null) => void;
}>) {
  const { t } = useInterfaceLanguage();
  const own = task.sprint;
  if (own?.state === "completed") {
    return (
      <div className="grid min-w-0 gap-1.5">
        <div className="flex items-center gap-1">
          <span id={`${id}-term`} className="text-sm font-medium">
            {t("taskPage.field.sprint")}
          </span>
          <FieldHelp field="sprint" />
        </div>
        <p aria-labelledby={`${id}-term`} className="text-sm">
          <SprintName sprint={own} />
        </p>
        <p className="text-xs text-muted-foreground">{t("taskPage.note.completedSprint")}</p>
      </div>
    );
  }
  const subtask = task.parent !== null;
  const ownMissing = own !== null && !sprints.some((sprint) => sprint.id === own.id);
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex items-center gap-1">
        <label htmlFor={id} className="text-sm font-medium">
          {t("taskPage.field.sprint")}
        </label>
        <FieldHelp field="sprint" />
      </div>
      <FieldSelect<string | null>
        id={id}
        value={own?.id ?? null}
        disabled={busy || subtask}
        aria-describedby={subtask ? `${id}-note` : undefined}
        options={[
          { value: null, label: t("taskPage.value.noSprint") },
          ...[...sprints, ...(ownMissing ? [own] : [])].map((sprint) => ({
            value: sprint.id,
            label: t("taskPage.option.sprint", {
              name: sprint.name,
              state: t(SPRINT_STATE_KEYS[sprint.state]),
            }),
          })),
        ]}
        onChange={onSprint}
      />
      {subtask && (
        <p id={`${id}-note`} className="text-xs text-muted-foreground">
          {t("taskPage.note.subtaskSprint")}
        </p>
      )}
    </div>
  );
}
