import { z } from "zod";

/**
 * One entry of the **Problem catalogue** (WT-19): everything a **Problem code** means for
 * factories, OpenAPI and docs. Codes are never renamed or reused (canonical doc 0004
 * section 4).
 */
export interface ProblemCatalogueEntry {
  status: number;
  detail: string;
  documentation: string;
  retryAfter?: true;
  hasCurrent?: true;
}

/**
 * The **Problem catalogue**: every **Problem code** once. `PROBLEM_CODES` / `ProblemCode`
 * are derived from its keys.
 */
export const PROBLEM_CATALOGUE = {
  invalid_request: {
    status: 400,
    detail: "The request is not valid.",
    documentation: "The request body or parameters are not valid.",
  },
  unauthenticated: {
    status: 401,
    detail: "Valid credentials are required.",
    documentation: "Valid credentials are required.",
  },
  forbidden: {
    status: 403,
    detail: "You are not allowed to do this.",
    documentation: "The caller is not allowed to do this.",
  },
  invalid_setup_token: {
    status: 403,
    detail: "The setup token is missing or not correct.",
    documentation: "The first-run setup's token is missing or wrong.",
  },
  setup_token_not_configured: {
    status: 403,
    detail: "First-run setup needs SETUP_TOKEN in the server's configuration.",
    documentation: "A production server has no setup token configured.",
  },
  not_found: {
    status: 404,
    detail: "The resource does not exist.",
    documentation: "The resource does not exist.",
  },
  invalid_link: {
    status: 404,
    detail: "This link is no longer valid. Ask an administrator for a new one.",
    documentation: "A one-time link that cannot be used.",
  },
  conflict: {
    status: 409,
    detail: "The request conflicts with the current state.",
    documentation: "A generic conflict when no more specific code applies.",
  },
  last_admin: {
    status: 409,
    detail: "This would leave the installation without an active administrator.",
    documentation: "The change would leave no active Admin.",
  },
  team_name_taken: {
    status: 409,
    detail: "Another team already has this name.",
    documentation: "Another team has that name.",
  },
  account_inactive: {
    status: 409,
    detail: "This person is deactivated.",
    documentation: "The person to assign or add is deactivated.",
  },
  version_conflict: {
    status: 409,
    detail: "This was changed by someone else. Reload it and try again.",
    documentation:
      "The entity changed since the `version` sent; `current` holds it as its `GET` returns it.",
    hasCurrent: true,
  },
  project_key_taken: {
    status: 409,
    detail: "Another project already has this key.",
    documentation: "Another project has that key.",
  },
  attachment_quota_exceeded: {
    status: 409,
    detail: "The project has insufficient attachment storage.",
    documentation: "The file exceeds the remaining attachment quota of the project.",
  },
  project_archived: {
    status: 409,
    detail: "This project is archived. Unarchive it to change it.",
    documentation: "The project is archived, so read-only.",
  },
  work_item_reservation_lost: {
    status: 409,
    detail: "This session no longer holds the work-item reservation.",
    documentation: "The acquisition has expired, been released, or belongs to another session.",
  },
  work_item_reserved: {
    status: 409,
    detail: "Another session holds this work-item reservation.",
    documentation: "Another session holds this work-item reservation.",
  },
  last_done_column: {
    status: 409,
    detail: "A project needs at least one done column. Add another one first.",
    documentation: "The change would leave the project without a Done column.",
  },
  team_in_use: {
    status: 409,
    detail:
      "Tasks are assigned to this team, including deleted ones. Reassign them before deleting it.",
    documentation: "A task is assigned to the team.",
  },
  column_not_empty: {
    status: 409,
    detail: "This column holds tasks. Move them before deleting it.",
    documentation: "The column still holds tasks.",
  },
  agent_name_taken: {
    status: 409,
    detail: "Another agent already has this name.",
    documentation: "Another agent has that name.",
  },
  too_many_tokens: {
    status: 409,
    detail: "This agent already has 10 usable tokens. Revoke one first.",
    documentation: "The agent already holds 10 usable tokens.",
  },
  agent_disabled: {
    status: 409,
    detail: "This agent is disabled. Re-enable it first.",
    documentation: "The agent is disabled.",
  },
  label_name_taken: {
    status: 409,
    detail: "Another label of this project already has this name.",
    documentation: "Another label of the project has that name, ignoring case.",
  },
  too_many_labels: {
    status: 409,
    detail: "This project already has 200 labels. Delete one first.",
    documentation: "The project already has 200 labels.",
  },
  link_exists: {
    status: 409,
    detail: "These tasks already have this link.",
    documentation: "The two tasks already have that link.",
  },
  too_many_links: {
    status: 409,
    detail: "A task of this link already has 100 links.",
    documentation: "A task of the link already has 100 links.",
  },
  has_subtasks: {
    status: 409,
    detail: "This task has sub-tasks. Delete or detach them first.",
    documentation: "The task has live sub-tasks, so it cannot be deleted.",
  },
  too_many_subtasks: {
    status: 409,
    detail: "This task already has 100 sub-tasks. Delete or detach one first.",
    documentation: "The parent already has 100 live sub-tasks.",
  },
  sprints_disabled: {
    status: 409,
    detail: "This project does not use sprints. Turn them on first.",
    documentation: "The project does not use sprints.",
  },
  sprint_active: {
    status: 409,
    detail: "A sprint is active in this project. Complete it first.",
    documentation: "A sprint is active: sprints cannot be turned off, nor another start.",
  },
  sprint_not_planned: {
    status: 409,
    detail: "Only a planned sprint can be deleted.",
    documentation: "Only a planned sprint can be deleted or started.",
  },
  sprint_completed: {
    status: 409,
    detail: "This sprint is completed and cannot change.",
    documentation: "The sprint is completed, so it cannot change.",
  },
  sprint_not_active: {
    status: 409,
    detail: "Only the active sprint can be completed.",
    documentation: "Only the active sprint can be completed.",
  },
  no_active_sprint: {
    status: 409,
    detail: "No sprint is active in this project. Start one, or keep the task in the backlog.",
    documentation: "A column is asked in a project with sprints, and none is active.",
  },
  subtask_follows_parent: {
    status: 409,
    detail: "A sub-task follows its parent's sprint: move the parent instead.",
    documentation: "A sub-task's place disagrees with its parent's sprint.",
  },
  payload_too_large: {
    status: 413,
    detail: "The request body is too large.",
    documentation: "The request body is larger than the budget.",
  },
  unsupported_media_type: {
    status: 415,
    detail: "The request body must be sent as application/json.",
    documentation: "The request body has an unsupported media type.",
  },
  rate_limited: {
    status: 429,
    detail: "Too many requests. Try again later.",
    documentation: "Too many requests; retry after the stated seconds.",
    retryAfter: true,
  },
  too_many_streams: {
    status: 429,
    detail: "Too many open event streams. Close one, or try again later.",
    documentation: "The account holds 10 event streams on this app process.",
    retryAfter: true,
  },
  server_busy: {
    status: 429,
    detail: "The server is busy. Try again in a moment.",
    documentation: "A password hash is needed while the hashing queue is full.",
    retryAfter: true,
  },
  internal_error: {
    status: 500,
    detail: "An unexpected error occurred.",
    documentation: "An unexpected server error.",
  },
} as const satisfies Record<string, ProblemCatalogueEntry>;

export type ProblemCode = keyof typeof PROBLEM_CATALOGUE;

/** Every **Problem code**, derived from the **Problem catalogue** keys. */
export const PROBLEM_CODES = Object.keys(PROBLEM_CATALOGUE) as [ProblemCode, ...ProblemCode[]];

export const problemCodeSchema = z.enum(PROBLEM_CODES);

/** One failing field of an invalid request. Never contains the rejected value. */
export const fieldErrorSchema = z.strictObject({
  path: z.string().meta({
    description: "Dotted path of the field, e.g. `evidence.http.status`. Empty for the root.",
  }),
  message: z.string(),
});

export type FieldError = z.infer<typeof fieldErrorSchema>;

/** Body of every error response: RFC 9457 problem details plus `code` and `requestId`. */
export const problemSchema = z
  .strictObject({
    type: z.literal("about:blank"),
    title: z.string().meta({ description: "The HTTP status phrase." }),
    status: z.int().min(400).max(599),
    code: problemCodeSchema.meta({
      description: "Stable, machine-readable error code. This is what clients branch on.",
    }),
    detail: z.string().meta({ description: "Explanation for people. Wording may change." }),
    requestId: z.uuid().meta({ description: "Same value as the `X-Request-Id` header." }),
    errors: z
      .array(fieldErrorSchema)
      .optional()
      .meta({ description: "Present on validation failures: one entry per failing field." }),
    current: z.unknown().optional().meta({
      description:
        "Only with `version_conflict`: the entity as it is now, as its `GET` returns it.",
    }),
  })
  .meta({
    id: "Problem",
    description: "An error, as RFC 9457 problem details (`application/problem+json`).",
  });

export type Problem = z.infer<typeof problemSchema>;

export const PROBLEM_CONTENT_TYPE = "application/problem+json";
