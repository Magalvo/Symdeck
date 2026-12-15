import { describe, expect, it } from "vitest";

import { PROBLEM_CATALOGUE, type ProblemCode } from "@/lib/schemas/problem";

import * as errors from "./errors";
import {
  ApiError,
  conflict,
  forbidden,
  internalError,
  invalidRequest,
  invalidSetupToken,
  notFound,
  payloadTooLarge,
  rateLimited,
  serverBusy,
  setupTokenNotConfigured,
  tooManyStreams,
  unauthenticated,
  unsupportedMediaType,
  versionConflict,
} from "./errors";

describe("versionConflict (WS-027)", () => {
  it("is a 409 version_conflict carrying the current entity", () => {
    const current = { id: "x", name: "Board", version: 4 };

    const error = versionConflict(current);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(409);
    expect(error.code).toBe("version_conflict");
    expect(error.current).toBe(current);
    expect(error.detail.length).toBeGreaterThan(0);
  });

  it("is the only constructor that sets current", () => {
    for (const error of [
      invalidRequest(),
      unauthenticated(),
      forbidden(),
      notFound(),
      conflict("x"),
      unsupportedMediaType(),
      rateLimited(1),
      internalError(),
    ]) {
      expect(error.current, error.code).toBeUndefined();
    }
  });
});

describe("ApiError constructors", () => {
  it.each([
    ["invalidRequest", invalidRequest(), 400, "Bad Request", "invalid_request"],
    ["unauthenticated", unauthenticated(), 401, "Unauthorized", "unauthenticated"],
    ["forbidden", forbidden(), 403, "Forbidden", "forbidden"],
    ["invalidSetupToken", invalidSetupToken(), 403, "Forbidden", "invalid_setup_token"],
    [
      "setupTokenNotConfigured",
      setupTokenNotConfigured(),
      403,
      "Forbidden",
      "setup_token_not_configured",
    ],
    ["notFound", notFound(), 404, "Not Found", "not_found"],
    ["serverBusy", serverBusy(), 429, "Too Many Requests", "server_busy"],
    ["conflict", conflict("Already exists."), 409, "Conflict", "conflict"],
    [
      "unsupportedMediaType",
      unsupportedMediaType(),
      415,
      "Unsupported Media Type",
      "unsupported_media_type",
    ],
    ["payloadTooLarge", payloadTooLarge(), 413, "Content Too Large", "payload_too_large"],
    ["rateLimited", rateLimited(30), 429, "Too Many Requests", "rate_limited"],
    ["tooManyStreams", tooManyStreams(), 429, "Too Many Requests", "too_many_streams"],
    ["internalError", internalError(), 500, "Internal Server Error", "internal_error"],
  ])("%s carries the status and code of doc 0004", (_name, error, status, title, code) => {
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toBeInstanceOf(Error);
    expect(error.status).toBe(status);
    expect(error.title).toBe(title);
    expect(error.code).toBe(code);
    expect(error.detail.length).toBeGreaterThan(0);
  });

  it("keeps the per-field errors of an invalid request", () => {
    const fieldErrors = [{ path: "title", message: "Required" }];

    expect(invalidRequest(fieldErrors).errors).toEqual(fieldErrors);
    expect(invalidRequest().errors).toBeUndefined();
  });

  it("keeps a custom detail", () => {
    expect(conflict("Already exists.").detail).toBe("Already exists.");
    expect(notFound("No such project.").detail).toBe("No such project.");
  });

  it("asks a client with too many streams to wait 30 seconds (WS-047)", () => {
    expect(tooManyStreams().retryAfterSeconds).toBe(30);
  });

  it("asks a client of a busy server to wait one second (WS-056)", () => {
    expect(serverBusy().retryAfterSeconds).toBe(1);
  });

  it("keeps the wait of a rate limit, in whole seconds", () => {
    expect(rateLimited(30).retryAfterSeconds).toBe(30);
    expect(rateLimited(0.2).retryAfterSeconds).toBe(1);
  });
});

describe("payloadTooLarge (WS-044)", () => {
  it("does not state the limit in its detail", () => {
    expect(payloadTooLarge().detail).toBe("The request body is too large.");
    expect(payloadTooLarge().detail).not.toMatch(/\d/);
  });
});

/** Default factory call for each code: args only when the signature requires them. */
function defaultError(code: ProblemCode): ApiError {
  switch (code) {
    case "invalid_request":
      return errors.invalidRequest();
    case "unauthenticated":
      return errors.unauthenticated();
    case "forbidden":
      return errors.forbidden();
    case "invalid_setup_token":
      return errors.invalidSetupToken();
    case "setup_token_not_configured":
      return errors.setupTokenNotConfigured();
    case "not_found":
      return errors.notFound();
    case "conflict":
      return errors.conflict(PROBLEM_CATALOGUE.conflict.detail);
    case "last_admin":
      return errors.lastAdmin();
    case "version_conflict":
      return errors.versionConflict({ id: "x", version: 1 });
    case "team_in_use":
      return errors.teamInUse();
    case "column_not_empty":
      return errors.columnNotEmpty();
    case "last_done_column":
      return errors.lastDoneColumn();
    case "project_key_taken":
      return errors.projectKeyTaken();
    case "attachment_quota_exceeded":
      return errors.attachmentQuotaExceeded();
    case "project_archived":
      return errors.projectArchived();
    case "work_item_reserved":
      return errors.workItemReserved();
    case "work_item_reservation_lost":
      return errors.workItemReservationLost();
    case "team_name_taken":
      return errors.teamNameTaken();
    case "agent_name_taken":
      return errors.agentNameTaken();
    case "too_many_tokens":
      return errors.tooManyTokens();
    case "agent_disabled":
      return errors.agentDisabled();
    case "account_inactive":
      return errors.accountInactive();
    case "invalid_link":
      return errors.invalidLink();
    case "unsupported_media_type":
      return errors.unsupportedMediaType();
    case "payload_too_large":
      return errors.payloadTooLarge();
    case "rate_limited":
      return errors.rateLimited(12);
    case "too_many_streams":
      return errors.tooManyStreams();
    case "server_busy":
      return errors.serverBusy();
    case "internal_error":
      return errors.internalError();
    case "label_name_taken":
      return errors.labelNameTaken();
    case "too_many_labels":
      return errors.tooManyLabels();
    case "link_exists":
      return errors.linkExists();
    case "too_many_links":
      return errors.tooManyLinks(PROBLEM_CATALOGUE.too_many_links.detail);
    case "too_many_subtasks":
      return errors.tooManySubtasks();
    case "has_subtasks":
      return errors.hasSubtasks(2);
    case "sprints_disabled":
      return errors.sprintsDisabled();
    case "sprint_active":
      return errors.sprintActive();
    case "sprint_not_planned":
      return errors.sprintNotPlanned();
    case "sprint_not_active":
      return errors.sprintNotActive();
    case "no_active_sprint":
      return errors.noActiveSprint();
    case "subtask_follows_parent":
      return errors.subtaskFollowsParent();
    case "sprint_completed":
      return errors.sprintCompleted();
    default: {
      const _exhaustive: never = code;
      return _exhaustive;
    }
  }
}

describe("error factories and the problem catalogue (WI-164)", () => {
  it("matches each factory's status, code and default detail to the catalogue", () => {
    for (const code of Object.keys(PROBLEM_CATALOGUE) as ProblemCode[]) {
      const entry = PROBLEM_CATALOGUE[code];
      const error = defaultError(code);
      expect(error.code).toBe(code);
      expect(error.status).toBe(entry.status);
      if (code === "has_subtasks") {
        expect(error.detail).toContain("sub-task");
      } else if (code === "rate_limited") {
        expect(error.detail).toBe(entry.detail);
        expect(error.retryAfterSeconds).toBe(12);
      } else {
        expect(error.detail).toBe(entry.detail);
      }
    }
  });

  it("keeps code and status when detail is overridden", () => {
    const error = errors.notFound("Gone elsewhere.");
    expect(error.code).toBe("not_found");
    expect(error.status).toBe(PROBLEM_CATALOGUE.not_found.status);
    expect(error.detail).toBe("Gone elsewhere.");
  });

  it("puts current on version_conflict and Retry-After on the flagged codes", () => {
    expect(PROBLEM_CATALOGUE.version_conflict.hasCurrent).toBe(true);
    const conflictError = errors.versionConflict({ id: "t", version: 2 });
    expect(conflictError.current).toEqual({ id: "t", version: 2 });

    expect(PROBLEM_CATALOGUE.rate_limited.retryAfter).toBe(true);
    expect(errors.rateLimited(3.2).retryAfterSeconds).toBe(4);
    expect(errors.tooManyStreams().retryAfterSeconds).toBe(30);
    expect(errors.serverBusy().retryAfterSeconds).toBe(1);
  });

  it("keeps the generic conflict factory", () => {
    const error = errors.conflict("Custom conflict.");
    expect(error.code).toBe("conflict");
    expect(error.status).toBe(409);
    expect(error.detail).toBe("Custom conflict.");
  });
});
