import { type FieldError, PROBLEM_CATALOGUE, type ProblemCode } from "@/lib/schemas/problem";

interface ApiErrorInit {
  status: number;
  title: string;
  code: ProblemCode;
  detail: string;
  errors?: readonly FieldError[] | undefined;
  retryAfterSeconds?: number | undefined;
  current?: unknown;
}

const STATUS_TITLE: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  413: "Content Too Large",
  415: "Unsupported Media Type",
  429: "Too Many Requests",
  500: "Internal Server Error",
};

function titleFor(status: number): string {
  const title = STATUS_TITLE[status];
  if (title === undefined) {
    throw new Error(`No HTTP title for status ${String(status)}`);
  }
  return title;
}

/**
 * An expected failure of an API call (canonical doc 0004, section 4). Route handlers and
 * services throw it; the route wrapper turns it into a problem-details response. Nothing
 * in it may be secret: `detail` and `errors` are sent to the client as they are.
 */
export class ApiError extends Error {
  readonly status: number;
  /** The HTTP status phrase. */
  readonly title: string;
  readonly code: ProblemCode;
  readonly detail: string;
  readonly errors: readonly FieldError[] | undefined;
  /** Only on rate limits: sent as the `Retry-After` header. */
  readonly retryAfterSeconds: number | undefined;
  /** Only on `version_conflict`: the entity as it is now, sent as `current` (WS-027). */
  readonly current: unknown;

  constructor(init: ApiErrorInit) {
    super(init.detail);
    this.name = "ApiError";
    this.status = init.status;
    this.title = init.title;
    this.code = init.code;
    this.detail = init.detail;
    this.errors = init.errors;
    this.retryAfterSeconds = init.retryAfterSeconds;
    this.current = init.current;
  }
}

/** Build an `ApiError` from the **Problem catalogue** entry for `code`. */
function fromCatalogue(
  code: ProblemCode,
  init: {
    detail?: string | undefined;
    errors?: readonly FieldError[] | undefined;
    retryAfterSeconds?: number | undefined;
    current?: unknown;
  } = {},
): ApiError {
  const entry = PROBLEM_CATALOGUE[code];
  return new ApiError({
    status: entry.status,
    title: titleFor(entry.status),
    code,
    detail: init.detail ?? entry.detail,
    errors: init.errors,
    retryAfterSeconds: init.retryAfterSeconds,
    current: init.current,
  });
}

export function invalidRequest(errors?: readonly FieldError[], detail?: string): ApiError {
  return fromCatalogue("invalid_request", { detail, errors });
}

export function unauthenticated(detail?: string): ApiError {
  return fromCatalogue("unauthenticated", { detail });
}

export function forbidden(detail?: string): ApiError {
  return fromCatalogue("forbidden", { detail });
}

/** The first-run setup's token is missing or wrong (WS-050). The same for both cases. */
export function invalidSetupToken(): ApiError {
  return fromCatalogue("invalid_setup_token");
}

/**
 * A production server with no `SETUP_TOKEN` refuses the first-run setup (WS-055). Says only
 * what the setup page says too; never a value.
 */
export function setupTokenNotConfigured(): ApiError {
  return fromCatalogue("setup_token_not_configured");
}

export function notFound(detail?: string): ApiError {
  return fromCatalogue("not_found", { detail });
}

export function workItemReservationLost(): ApiError {
  return fromCatalogue("work_item_reservation_lost");
}

export function workItemReserved(): ApiError {
  return fromCatalogue("work_item_reserved");
}

export function conflict(detail: string): ApiError {
  return fromCatalogue("conflict", { detail });
}

/** `409` with the specific code of WS-018: the change would leave no active Admin. */
export function lastAdmin(detail?: string): ApiError {
  return fromCatalogue("last_admin", { detail });
}

/**
 * `409` with the specific code of WS-027: the change was based on an older `version`.
 * `current` is the entity as its `GET` returns it, so it holds nothing the caller cannot read.
 */
export function versionConflict(current: unknown, detail?: string): ApiError {
  return fromCatalogue("version_conflict", { detail, current });
}

/** `409` with the specific code of WS-030: a task is assigned to the team. */
export function teamInUse(detail?: string): ApiError {
  return fromCatalogue("team_in_use", { detail });
}

/** `409` with the specific code of WS-030: the column holds tasks. */
export function columnNotEmpty(detail?: string): ApiError {
  return fromCatalogue("column_not_empty", { detail });
}

/** `409` with the specific code of WS-029: a project keeps at least one `done` column. */
export function lastDoneColumn(detail?: string): ApiError {
  return fromCatalogue("last_done_column", { detail });
}

/** `409` with the specific code of WS-028: another project has this key. */
export function projectKeyTaken(detail?: string): ApiError {
  return fromCatalogue("project_key_taken", { detail });
}

/** `409` with the specific code of WS-028: the project is archived, so it is read-only. */
export function projectArchived(detail?: string): ApiError {
  return fromCatalogue("project_archived", { detail });
}

/** `409` with the specific code of WS-026: another team has this name, ignoring case. */
export function teamNameTaken(detail?: string): ApiError {
  return fromCatalogue("team_name_taken", { detail });
}

/** `409` (WS-075): another agent has this name, ignoring case. */
export function agentNameTaken(detail?: string): ApiError {
  return fromCatalogue("agent_name_taken", { detail });
}

/** `409` (WS-075): the agent already holds 10 usable tokens (WT-05 decision 4). */
export function tooManyTokens(detail?: string): ApiError {
  return fromCatalogue("too_many_tokens", { detail });
}

/** `409` (WS-075): a disabled agent gets no new token. */
export function agentDisabled(detail?: string): ApiError {
  return fromCatalogue("agent_disabled", { detail });
}

/** `409` with the specific code of WS-026: the account is deactivated. */
export function accountInactive(detail?: string): ApiError {
  return fromCatalogue("account_inactive", { detail });
}

/**
 * `404` with the specific code of WS-019: the one-time link is unknown, used, expired,
 * replaced, or belongs to a deactivated account. Deliberately one answer for all of them.
 */
export function invalidLink(detail?: string): ApiError {
  return fromCatalogue("invalid_link", { detail });
}

export function unsupportedMediaType(detail?: string): ApiError {
  return fromCatalogue("unsupported_media_type", { detail });
}

/** `413` (WS-044): the JSON body is larger than the budget. The detail does not state it. */
export function payloadTooLarge(): ApiError {
  return fromCatalogue("payload_too_large");
}

export function rateLimited(retryAfterSeconds: number): ApiError {
  return fromCatalogue("rate_limited", {
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterSeconds)),
  });
}

/** An account already holds the most event streams a process allows (WS-047). */
export function tooManyStreams(): ApiError {
  return fromCatalogue("too_many_streams", { retryAfterSeconds: 30 });
}

/** The password hashing queue is full (WS-056): try again in a second. */
export function serverBusy(): ApiError {
  return fromCatalogue("server_busy", { retryAfterSeconds: 1 });
}

export function internalError(): ApiError {
  return fromCatalogue("internal_error");
}

/** `409` (WS-107): another label of the project has this name, ignoring case. */
export function labelNameTaken(detail?: string): ApiError {
  return fromCatalogue("label_name_taken", { detail });
}

/** `409` (WS-107): the project already has its 200 labels (WT-07 decision 8). */
export function tooManyLabels(detail?: string): ApiError {
  return fromCatalogue("too_many_labels", { detail });
}

/** `409` (WS-134): the two tasks already have this link. */
export function linkExists(detail?: string): ApiError {
  return fromCatalogue("link_exists", { detail });
}

/** `409` (WS-134): a task already has its 100 links (WT-09 decision 3). */
export function tooManyLinks(detail: string): ApiError {
  return fromCatalogue("too_many_links", { detail });
}

/** `409` (WS-133): a parent already has 100 live sub-tasks (WT-09 decision 3). */
export function tooManySubtasks(detail?: string): ApiError {
  return fromCatalogue("too_many_subtasks", { detail });
}

/** `409` (WS-133): a task with live sub-tasks cannot be deleted (WT-09 decision 5). */
export function hasSubtasks(count: number): ApiError {
  return fromCatalogue("has_subtasks", {
    detail: `This task has ${String(count)} sub-task${count === 1 ? "" : "s"}. Delete or detach ${count === 1 ? "it" : "them"} first.`,
  });
}

/** `409` (WS-140): the project does not use sprints (WT-10 decision 4). */
export function sprintsDisabled(detail?: string): ApiError {
  return fromCatalogue("sprints_disabled", { detail });
}

/** `409` (WS-140): sprints cannot be turned off while one is active (doc 0003 section 6). */
export function sprintActive(detail?: string): ApiError {
  return fromCatalogue("sprint_active", { detail });
}

/** `409` (WS-140): only a planned sprint can be deleted (WT-10 decision 8). */
export function sprintNotPlanned(detail?: string): ApiError {
  return fromCatalogue("sprint_not_planned", { detail });
}

/** `409` (WS-142): only the active sprint can be completed (WT-10 decision 7). */
export function sprintNotActive(detail?: string): ApiError {
  return fromCatalogue("sprint_not_active", { detail });
}

/** `409` (WS-141): a column needs an active sprint in a project with sprints (WT-10 decision 5). */
export function noActiveSprint(detail?: string): ApiError {
  return fromCatalogue("no_active_sprint", { detail });
}

/** `409` (WS-141): a sub-task is on the board exactly when its parent is (WT-10 decision 9). */
export function subtaskFollowsParent(detail?: string): ApiError {
  return fromCatalogue("subtask_follows_parent", { detail });
}

/** `409` (WS-140): a completed sprint is a record and cannot change (WT-10 decision 8). */
export function sprintCompleted(detail?: string): ApiError {
  return fromCatalogue("sprint_completed", { detail });
}

export function attachmentQuotaExceeded(): ApiError {
  return fromCatalogue("attachment_quota_exceeded");
}
