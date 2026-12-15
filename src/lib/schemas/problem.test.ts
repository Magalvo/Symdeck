import { describe, expect, it } from "vitest";

import {
  PROBLEM_CATALOGUE,
  PROBLEM_CODES,
  type ProblemCatalogueEntry,
  problemSchema,
} from "./problem";

const minimal = {
  type: "about:blank",
  title: "Not Found",
  status: 404,
  code: "not_found",
  detail: "The resource does not exist.",
  requestId: "0f8b6c1e-3a52-4d7b-9a51-0c1f1c2d3e4f",
};

describe("problemSchema", () => {
  it("accepts a minimal problem", () => {
    expect(problemSchema.parse(minimal)).toEqual(minimal);
  });

  it("accepts a validation problem with per-field errors", () => {
    const problem = {
      ...minimal,
      title: "Bad Request",
      status: 400,
      code: "invalid_request",
      errors: [{ path: "evidence.http.status", message: "Must be a whole number" }],
    };

    expect(problemSchema.parse(problem)).toEqual(problem);
  });

  it("knows the base codes of canonical doc 0004 and the specific ones of work-specs", () => {
    expect([...PROBLEM_CODES].sort()).toEqual([
      "account_inactive",
      "agent_disabled",
      "agent_name_taken",
      "attachment_quota_exceeded",
      "column_not_empty",
      "conflict",
      "forbidden",
      "has_subtasks",
      "internal_error",
      "invalid_link",
      "invalid_request",
      "invalid_setup_token",
      "label_name_taken",
      "last_admin",
      "last_done_column",
      "link_exists",
      "no_active_sprint",
      "not_found",
      "payload_too_large",
      "project_archived",
      "project_key_taken",
      "rate_limited",
      "server_busy",
      "setup_token_not_configured",
      "sprint_active",
      "sprint_completed",
      "sprint_not_active",
      "sprint_not_planned",
      "sprints_disabled",
      "subtask_follows_parent",
      "team_in_use",
      "team_name_taken",
      "too_many_labels",
      "too_many_links",
      "too_many_streams",
      "too_many_subtasks",
      "too_many_tokens",
      "unauthenticated",
      "unsupported_media_type",
      "version_conflict",
      "work_item_reservation_lost",
      "work_item_reserved",
    ]);
  });

  it("derives PROBLEM_CODES from the problem catalogue keys", () => {
    expect([...PROBLEM_CODES].sort()).toEqual(Object.keys(PROBLEM_CATALOGUE).sort());
  });

  it("gives every catalogue entry a status, detail, documentation, and the right flags", () => {
    const retryAfterCodes = new Set(["rate_limited", "too_many_streams", "server_busy"]);
    for (const code of PROBLEM_CODES) {
      const entry: ProblemCatalogueEntry = PROBLEM_CATALOGUE[code];
      expect(entry.status).toBeGreaterThanOrEqual(400);
      expect(entry.status).toBeLessThanOrEqual(599);
      expect(entry.detail.length).toBeGreaterThan(0);
      expect(entry.documentation.length).toBeGreaterThan(0);
      if (retryAfterCodes.has(code)) {
        expect(entry.retryAfter).toBe(true);
      } else {
        expect(entry.retryAfter).toBeUndefined();
      }
      if (code === "version_conflict") {
        expect(entry.hasCurrent).toBe(true);
      } else {
        expect(entry.hasCurrent).toBeUndefined();
      }
    }
  });

  it("accepts the current entity of a version conflict", () => {
    const problem = {
      ...minimal,
      title: "Conflict",
      status: 409,
      code: "version_conflict",
      current: { id: "x", version: 3 },
    };

    expect(problemSchema.parse(problem)).toEqual(problem);
  });

  it("rejects an unknown code", () => {
    expect(problemSchema.safeParse({ ...minimal, code: "teapot" }).success).toBe(false);
  });

  it("rejects a missing or malformed request id", () => {
    const { requestId: _requestId, ...withoutId } = minimal;

    expect(problemSchema.safeParse(withoutId).success).toBe(false);
    expect(problemSchema.safeParse({ ...minimal, requestId: "abc" }).success).toBe(false);
  });

  it("rejects a status that is not an error", () => {
    expect(problemSchema.safeParse({ ...minimal, status: 200 }).success).toBe(false);
  });

  it("rejects extra fields, at the top level and inside errors", () => {
    expect(problemSchema.safeParse({ ...minimal, stack: "at foo" }).success).toBe(false);
    expect(
      problemSchema.safeParse({
        ...minimal,
        errors: [{ path: "a", message: "b", value: "secret" }],
      }).success,
    ).toBe(false);
  });
});
