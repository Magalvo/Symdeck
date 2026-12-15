"use client";

import Link from "next/link";
import { Fragment, type ReactNode, useState } from "react";
import { z } from "zod";

import { AccountName } from "@/components/account-name";
import { taskHref, TYPE_KEYS } from "@/components/board/task-card";
import { useInterfaceLanguage } from "@/components/interface-language";
import { Button } from "@/components/ui/button";
import {
  formatCalendarDate,
  formatRelativeTime,
  formatTimestamp,
  type InterfaceLanguage,
  type MessageKey,
  type T,
} from "@/lib/i18n";
import { PRODUCT_NAME } from "@/lib/product-name";
import { accountRefSchema } from "@/lib/schemas/account-ref";
import type { ActivityEvent } from "@/lib/schemas/activity";
import { severitySchema, TASK_LINK_TYPES } from "@/lib/schemas/bug-reports";
import { TASK_HISTORY_FIELDS } from "@/lib/schemas/task-fields";
import { prioritySchema, taskTypeSchema } from "@/lib/schemas/tasks";

import { SEVERITY_KEYS } from "./bug-labels";
import { LINK_GROUPS } from "./link-readings";
import { PRIORITY_KEYS } from "./task-meta";

// One line of a task's timeline: an event as a sentence (WS-119 section 3), in the reader's
// interface language (WS-185). Values are read with the shapes of WS-117 and checked; one
// that does not match reads "changed the field".

/** A catalogue sentence with each place filled: by stored text, a number or an element. */
type Say = (key: MessageKey, places?: Readonly<Record<string, ReactNode>>) => ReactNode;

/**
 * Resolves the sentence with its places open, then puts each value in its place. A stored
 * value is never read for places, so a title holding `{actor}` stays as written (WS-185).
 * A place with no value is left empty: the reader never sees a place's name.
 */
function sayer(t: T): Say {
  return function say(key, places = {}) {
    const count = places.count;
    const sentence = t(key, typeof count === "number" ? { count } : undefined);
    const parts = sentence.split(/\{(\w+)\}/);
    return (
      <>
        {parts.map((part, index) =>
          index % 2 === 0 ? (
            part
          ) : (
            // The parts of one sentence never move, so their index is their key.
            <Fragment key={index}>{places[part] ?? ""}</Fragment>
          ),
        )}
      </>
    );
  };
}

interface Reader {
  language: InterfaceLanguage;
  t: T;
  say: Say;
}

const namedSchema = z.object({ id: z.string(), name: z.string().nullable() });
const labelsSchema = z.array(z.object({ id: z.string(), name: z.string() }));
const columnValueSchema = z.object({ column: namedSchema.nullable() });
const reportedSchema = z.object({ occurrences: z.number() });
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const linkSchema = z.object({
  type: z.enum(TASK_LINK_TYPES),
  direction: z.enum(["outgoing", "incoming"]),
  task: z.object({ id: z.string(), key: z.string() }).nullable(),
});

/** "linked this task: blocks API-3", the key a link to the task (WS-134 section 7). */
function linkChange({ t, say }: Reader, value: unknown, added: boolean): ReactNode {
  const parsed = linkSchema.safeParse(value);
  if (!parsed.success) {
    return say(added ? "activity.link.addedUnread" : "activity.link.removedUnread");
  }
  const { type, direction, task } = parsed.data;
  // `relates_to` reads the same both ways, so it has one reading (WS-136).
  const reading = LINK_GROUPS.find(
    (group) => group.type === type && (group.direction === direction || type === "relates_to"),
  );
  return say(added ? "activity.link.added" : "activity.link.removed", {
    reading: reading === undefined ? "" : t(reading.reading),
    task:
      task === null ? (
        t("activity.link.elsewhere")
      ) : (
        <Link
          href={taskHref(task.key)}
          className="font-mono underline-offset-4 hover:underline focus-visible:underline"
        >
          {task.key}
        </Link>
      ),
  });
}

/** "3 minutes ago", "2 days ago"; "just now" under a minute; the date after 30 days. */
export function relativeTime(at: Date, now: Date, language = "en"): string {
  return formatRelativeTime(language, at, now);
}

function quoted(text: string): string {
  return `“${text}”`;
}

/** The fields whose values a sentence names: "changed the priority from Low to High". */
const VALUE_FIELDS = ["title", "type", "severity", "priority", "dueDate", "storyPoints"] as const;
type ValueField = (typeof VALUE_FIELDS)[number];

/** Whether a field read from the wire is one of `list`. */
function isOneOf<Field extends string>(list: readonly Field[], field: string): field is Field {
  return (list as readonly string[]).includes(field);
}

/** A field's value as words, `null` when it has none, or `undefined` when it is not one. */
function labelled(
  { language, t }: Reader,
  field: ValueField,
  value: unknown,
): string | null | undefined {
  // Points read "none" when there are none: "changed the story points from none to 3"
  // (WS-139), in the task page's number format (WS-184).
  if (field === "storyPoints") {
    if (value === null) return t("activity.none");
    const parsed = z.number().safeParse(value);
    return parsed.success ? new Intl.NumberFormat(language).format(parsed.data) : undefined;
  }
  if (value === null) return null;
  const read = <Value extends string>(
    schema: z.ZodType<Value>,
    keys: Record<Value, MessageKey>,
  ) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? t(keys[parsed.data]) : undefined;
  };
  switch (field) {
    case "type":
      return read(taskTypeSchema, TYPE_KEYS);
    case "priority":
      return read(prioritySchema, PRIORITY_KEYS);
    case "severity":
      return read(severitySchema, SEVERITY_KEYS);
    case "dueDate": {
      const parsed = dateSchema.safeParse(value);
      return parsed.success ? formatCalendarDate(language, parsed.data) : undefined;
    }
    case "title": {
      const parsed = z.string().safeParse(value);
      return parsed.success ? quoted(parsed.data) : undefined;
    }
  }
}

/**
 * A field that names no id: title, type, priority, severity, due date or story points (the
 * description and the labels have sentences of their own, read before this one).
 */
function changedValue(
  reader: Reader,
  field: string,
  oldValue: unknown,
  newValue: unknown,
): ReactNode {
  if (!isOneOf(VALUE_FIELDS, field)) return undefined;
  const before = labelled(reader, field, oldValue);
  const after = labelled(reader, field, newValue);
  if (before === undefined || after === undefined) return undefined;
  const { say } = reader;
  if (before === null && after !== null) return say(`activity.field.${field}.set`, { after });
  if (after === null) return say(`activity.field.${field}.cleared`);
  return say(`activity.field.${field}.changed`, { before: before ?? "", after });
}

/** The fields that name a team, an epic, a sprint or a parent task. */
const REF_FIELDS = ["assigneeTeamId", "epicId", "sprintId", "parentId"] as const;

/** Assignee, team, epic, sprint or parent: "assigned it to", "changed … from … to …", "unassigned". */
function changedRef(
  { t, say }: Reader,
  field: string,
  oldValue: unknown,
  newValue: unknown,
): ReactNode {
  if (field === "assigneeAccountId") {
    const person = accountRefSchema.nullable();
    const before = person.safeParse(oldValue);
    const after = person.safeParse(newValue);
    if (!before.success || !after.success) return undefined;
    if (before.data === null && after.data === null) return undefined;
    if (before.data === null && after.data !== null) {
      return say("activity.field.assigneeAccountId.set", {
        name: <AccountName account={after.data} />,
      });
    }
    if (after.data === null && before.data !== null) {
      return say("activity.field.assigneeAccountId.cleared", {
        name: <AccountName account={before.data} />,
      });
    }
    if (before.data === null || after.data === null) return undefined;
    return say("activity.field.assigneeAccountId.changed", {
      before: <AccountName account={before.data} />,
      after: <AccountName account={after.data} />,
    });
  }
  if (!isOneOf(REF_FIELDS, field)) return undefined;
  const ref = namedSchema.nullable();
  const before = ref.safeParse(oldValue);
  const after = ref.safeParse(newValue);
  if (!before.success || !after.success) return undefined;
  if (before.data === null && after.data !== null) {
    return after.data.name === null
      ? say(`activity.field.${field}.setDeleted`)
      : say(`activity.field.${field}.set`, { name: after.data.name });
  }
  if (after.data === null && before.data !== null) {
    return before.data.name === null
      ? say(`activity.field.${field}.clearedDeleted`)
      : say(`activity.field.${field}.cleared`, { name: before.data.name });
  }
  if (before.data === null || after.data === null) return undefined;
  // A parent change moves the task between parents (WS-135 section 6).
  const deleted = t(`activity.field.${field}.deleted`);
  return say(`activity.field.${field}.changed`, {
    before: before.data.name ?? deleted,
    after: after.data.name ?? deleted,
  });
}

function changedLabels({ language, say }: Reader, oldValue: unknown, newValue: unknown): ReactNode {
  const before = labelsSchema.safeParse(oldValue ?? []);
  const after = labelsSchema.safeParse(newValue ?? []);
  if (!before.success || !after.success) return undefined;
  const had = new Set(before.data.map((label) => label.id));
  const has = new Set(after.data.map((label) => label.id));
  const added = after.data.filter((label) => !had.has(label.id)).map((label) => label.name);
  const removed = before.data.filter((label) => !has.has(label.id)).map((label) => label.name);
  const list = new Intl.ListFormat(language, { type: "conjunction" });
  const addedText =
    added.length > 0
      ? say("activity.labels.added", { count: added.length, names: list.format(added) })
      : undefined;
  const removedText =
    removed.length > 0
      ? say("activity.labels.removed", { count: removed.length, names: list.format(removed) })
      : undefined;
  if (addedText !== undefined && removedText !== undefined) {
    return say("activity.labels.both", { added: addedText, removed: removedText });
  }
  return addedText ?? removedText;
}

/** Where a task is: a column by its stored name, the backlog, or a deleted column. */
type Place = { kind: "column"; name: string } | { kind: "backlog" } | { kind: "deleted" };

function placeOf(value: unknown): Place | undefined {
  const parsed = columnValueSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { column } = parsed.data;
  if (column === null) return { kind: "backlog" };
  return column.name === null ? { kind: "deleted" } : { kind: "column", name: column.name };
}

const CREATED: Record<Place["kind"], MessageKey> = {
  column: "activity.created.column",
  backlog: "activity.created.backlog",
  deleted: "activity.created.deleted",
};

const MOVED: Record<Place["kind"], Record<Place["kind"], MessageKey>> = {
  column: {
    column: "activity.moved.columnToColumn",
    backlog: "activity.moved.columnToBacklog",
    deleted: "activity.moved.columnToDeleted",
  },
  backlog: {
    column: "activity.moved.backlogToColumn",
    backlog: "activity.moved.backlogToBacklog",
    deleted: "activity.moved.backlogToDeleted",
  },
  deleted: {
    column: "activity.moved.deletedToColumn",
    backlog: "activity.moved.deletedToBacklog",
    deleted: "activity.moved.deletedToDeleted",
  },
};

function nameOf(place: Place): string | undefined {
  return place.kind === "column" ? place.name : undefined;
}

function DescriptionChange({
  oldValue,
  newValue,
}: Readonly<{ oldValue: unknown; newValue: unknown }>) {
  const { t } = useInterfaceLanguage();
  const [open, setOpen] = useState(false);
  const before = z.string().catch("").parse(oldValue);
  const after = z.string().catch("").parse(newValue);
  return (
    <>
      {t("activity.field.description.unread")}{" "}
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto p-0 text-foreground underline"
        onClick={() => {
          setOpen(!open);
        }}
      >
        {t(open ? "activity.description.hide" : "activity.description.show")}
      </Button>
      {open && (
        <span className="mt-2 grid gap-2">
          <span className="grid gap-1">
            <span className="text-xs font-medium">{t("activity.description.before")}</span>
            <span className="rounded border p-2 break-words whitespace-pre-wrap">{before}</span>
          </span>
          <span className="grid gap-1">
            <span className="text-xs font-medium">{t("activity.description.after")}</span>
            <span className="rounded border p-2 break-words whitespace-pre-wrap">{after}</span>
          </span>
        </span>
      )}
    </>
  );
}

/** What the event did, after its actor's name. */
function what(reader: Reader, event: ActivityEvent): ReactNode {
  const { say } = reader;
  switch (event.type) {
    case "created": {
      const place = placeOf(event.newValue);
      if (place === undefined) return say("activity.created");
      return say(CREATED[place.kind], { column: nameOf(place) });
    }
    case "moved": {
      const from = placeOf(event.oldValue);
      const to = placeOf(event.newValue);
      if (from === undefined || to === undefined) return say("activity.moved");
      return say(MOVED[from.kind][to.kind], { from: nameOf(from), to: nameOf(to) });
    }
    case "deleted":
      return say("activity.deleted");
    case "restored":
      return say("activity.restored");
    case "reported_again": {
      const parsed = reportedSchema.safeParse(event.newValue);
      return parsed.success
        ? say("activity.reportedAgain.count", { count: parsed.data.occurrences })
        : say("activity.reportedAgain");
    }
    case "reservation_acquired":
      return say("activity.reservationAcquired");
    case "reservation_taken_over":
      return say("activity.reservationTakenOver");
    case "reservation_renewed":
      return say("activity.reservationRenewed");
    case "reservation_released":
      return say("activity.reservationReleased");
    case "attachment_added": {
      const parsed = z.object({ filename: z.string() }).safeParse(event.newValue);
      return parsed.success
        ? say("activity.attachmentAdded", parsed.data)
        : say("activity.attachmentAdded.unknown");
    }
    case "attachment_removed": {
      const parsed = z.object({ filename: z.string() }).safeParse(event.oldValue);
      return parsed.success
        ? say("activity.attachmentRemoved", parsed.data)
        : say("activity.attachmentRemoved.unknown");
    }
    case "linked":
      return linkChange(reader, event.newValue, true);
    case "unlinked":
      return linkChange(reader, event.oldValue, false);
    case "field_changed": {
      const field = event.field ?? "task";
      if (field === "description") {
        return <DescriptionChange oldValue={event.oldValue} newValue={event.newValue} />;
      }
      const sentence =
        field === "labels"
          ? changedLabels(reader, event.oldValue, event.newValue)
          : (changedValue(reader, field, event.oldValue, event.newValue) ??
            changedRef(reader, field, event.oldValue, event.newValue));
      if (sentence !== undefined) return sentence;
      return isOneOf(TASK_HISTORY_FIELDS, field)
        ? say(`activity.field.${field}.unread`)
        : say("activity.field.other", { field });
    }
  }
}

/** One change of the timeline: who, what, and when (WS-119 sections 3 and 4). */
export function ActivityLine({ event, now }: Readonly<{ event: ActivityEvent; now: Date }>) {
  const { language, t } = useInterfaceLanguage();
  const say = sayer(t);
  const at = new Date(event.createdAt);
  return (
    <p className="text-sm text-muted-foreground">
      {say("activity.line", {
        actor: (
          <span className="font-medium text-foreground">
            {event.actor === null ? PRODUCT_NAME : <AccountName account={event.actor} />}
          </span>
        ),
        action: what({ language, t, say }, event),
        time: (
          <time dateTime={event.createdAt} title={formatTimestamp(language, at)}>
            {relativeTime(at, now, language)}
          </time>
        ),
      })}
    </p>
  );
}
