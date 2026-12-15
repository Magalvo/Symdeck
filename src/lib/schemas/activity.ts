import { z } from "zod";

import type { EndpointContract } from "@/lib/openapi/contract";

import { accountRefSchema } from "./account-ref";
import { commentSchema } from "./comments";
import { pageSchema, paginationQuerySchema } from "./pagination";
import { fieldReference, TASK_HISTORY_FIELDS } from "./task-fields";
import { taskParamsSchema } from "./tasks";

// A task's activity: its history and its comments in one list (WS-117, WT-08 decision 10).

/** Something an entry names by id, with its name now; `null` once it no longer exists. */
export const namedRefSchema = z
  .strictObject({
    id: z.uuid(),
    name: z.string().nullable().meta({ description: "`null` when it no longer exists." }),
  })
  .meta({ id: "NamedRef" });

export type NamedRef = z.infer<typeof namedRefSchema>;

/** The history's event types the activity shows: `commented` is the comment itself. */
export const ACTIVITY_EVENT_TYPES = [
  "created",
  "field_changed",
  "moved",
  "deleted",
  "restored",
  "reported_again",
  "linked",
  "unlinked",
  "attachment_added",
  "attachment_removed",
  "reservation_acquired",
  "reservation_taken_over",
  "reservation_renewed",
  "reservation_released",
] as const;

/** "`a`, `b` and `c`", or with "or". */
function listed(names: readonly string[], conjunction = "and"): string {
  const quoted = names.map((name) => `\`${name}\``);
  const last = quoted.pop() ?? "";
  return quoted.length === 0 ? last : `${quoted.join(", ")} ${conjunction} ${last}`;
}

/** The history fields whose values are ids, answered by name (built from the catalogue). */
const NAMED_FIELDS = TASK_HISTORY_FIELDS.filter((field) => {
  const reference = fieldReference(field);
  return reference !== undefined && reference !== "accounts";
});
const ACCOUNT_FIELDS = TASK_HISTORY_FIELDS.filter((field) => fieldReference(field) === "accounts");

const FIELD_DESCRIPTION =
  `The changed field, for \`field_changed\`: ${listed(TASK_HISTORY_FIELDS, "or")}. ` +
  "More may be added: read one you do not know as a change to the task.";

const VALUES_DESCRIPTION =
  `Depends on \`type\` and \`field\`. \`field_changed\`: ${listed(ACCOUNT_FIELDS)} is an ` +
  `\`AccountRef\`, ${listed(NAMED_FIELDS)} are \`NamedRef\`s (an epic's name is its title, ` +
  "a parent's its key), `labels` is a list of `{ id, name }`, and every other field is its " +
  "value. `moved`: " +
  "`{ column: NamedRef | null }`, `null` for the backlog. `created`: the new task's fields, " +
  "with `column` as for `moved`. `attachment_added` (in `newValue`) and `attachment_removed` (in `oldValue`): `{ attachmentId, filename }`. `reported_again`: `{ reportId, occurrences }`. `linked` " +
  "(in `newValue`) and `unlinked` (in `oldValue`): `{ type, direction, task }`, the link as " +
  "this task reads it, `task` the other task's `{ id, key }`, or `null` when it is in a " +
  "project the caller may not reach. `null` when there is none.";

export const activityEventSchema = z
  .strictObject({
    kind: z.literal("event"),
    id: z.string().meta({ description: "The history entry's id." }),
    type: z.enum(ACTIVITY_EVENT_TYPES),
    field: z.string().nullable().meta({ description: FIELD_DESCRIPTION }),
    oldValue: z.unknown().meta({ description: VALUES_DESCRIPTION }),
    newValue: z.unknown().meta({ description: VALUES_DESCRIPTION }),
    actor: accountRefSchema
      .nullable()
      .meta({ description: "Who acted; `null` when no account did." }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: "TaskActivityEvent" });

export type ActivityEvent = z.infer<typeof activityEventSchema>;

export const activityCommentSchema = z
  .strictObject({ kind: z.literal("comment"), comment: commentSchema })
  .meta({ id: "TaskActivityComment" });

export const activityItemSchema = z.discriminatedUnion("kind", [
  activityCommentSchema,
  activityEventSchema,
]);

export type ActivityItem = z.infer<typeof activityItemSchema>;

export const activityPageSchema = pageSchema(activityItemSchema).meta({
  id: "TaskActivityPage",
});

export type ActivityPage = z.infer<typeof activityPageSchema>;

export const activityQuerySchema = paginationQuerySchema;

export type ActivityQuery = z.infer<typeof activityQuerySchema>;

export const listActivityContract = {
  method: "get",
  path: "/api/v1/tasks/{taskId}/activity",
  summary: "List a task's activity",
  description:
    "The task's history and its comments, oldest first, with keyset pagination. Accounts, " +
    "teams, epics and columns are named as they are now.",
  access: { kind: "permission", permission: "tasks:read" },
  request: { params: taskParamsSchema, query: activityQuerySchema },
  responses: {
    200: { description: "A page of the task's activity.", schema: activityPageSchema },
    404: { description: "There is no such task.", problem: true },
  },
} satisfies EndpointContract;
