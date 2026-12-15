import { describe, expect, it } from "vitest";

import {
  assertAuditDataSafe,
  AUDIT_ACTIONS,
  AUDIT_DATA_MAX_BYTES,
  auditActionSchema,
} from "./audit";

describe("auditActionSchema", () => {
  it("accepts every listed action", () => {
    for (const action of AUDIT_ACTIONS) {
      expect(auditActionSchema.parse(action)).toBe(action);
    }
  });

  it("includes the actions of WT-02 and of WS-026, WS-028, WS-029, WS-033, WS-075 and WS-087", () => {
    expect(AUDIT_ACTIONS).toHaveLength(55);
    // A person's own hidden columns of a board (WS-227).
    expect(AUDIT_ACTIONS).toContain("account.hidden_columns_changed");
    // Direct project access grants and revocations (WS-206).
    expect(AUDIT_ACTIONS).toContain("project.access_granted");
    // A person's own interface language (WS-179).
    expect(AUDIT_ACTIONS).toContain("account.interface_language_changed");
    // Sprints (WS-140), started and completed (WS-142).
    expect(AUDIT_ACTIONS.filter((action) => action.startsWith("sprint."))).toEqual([
      "sprint.created",
      "sprint.updated",
      "sprint.deleted",
      "sprint.started",
      "sprint.completed",
    ]);
    // Labels (WS-107).
    expect(AUDIT_ACTIONS.filter((action) => action.startsWith("label."))).toEqual([
      "label.created",
      "label.updated",
      "label.deleted",
    ]);
    // The triage pipeline's entry, one per bug report (WS-089).
    expect(AUDIT_ACTIONS).toContain("bug_report.triaged");
    expect(AUDIT_ACTIONS.filter((action) => action.startsWith("agent."))).toEqual([
      "agent.created",
      "agent.updated",
      "agent.disabled",
      "agent.reenabled",
      "agent.token_created",
      "agent.token_revoked",
    ]);
    expect(AUDIT_ACTIONS.filter((action) => action.startsWith("epic."))).toEqual([
      "epic.created",
      "epic.updated",
      "epic.closed",
      "epic.reopened",
    ]);
    expect(AUDIT_ACTIONS.filter((action) => action.startsWith("column."))).toEqual([
      "column.created",
      "column.updated",
      "column.moved",
      "column.deleted",
    ]);
    expect(AUDIT_ACTIONS.filter((action) => action.startsWith("project."))).toEqual([
      "project.created",
      "project.access_granted",
      "project.access_revoked",
      "project.access_recovered",
      "project.team_access_granted",
      "project.team_access_revoked",
      "project.updated",
      "project.triage_updated",
      "project.archived",
      "project.unarchived",
      "project.exported",
      "project.imported",
    ]);
    expect(AUDIT_ACTIONS).toContain("account.invitation_revoked");
    expect(AUDIT_ACTIONS.filter((action) => action.startsWith("team."))).toEqual([
      "team.created",
      "team.renamed",
      "team.deleted",
      "team.member_added",
      "team.member_removed",
    ]);
  });

  it("rejects unknown, empty and wrongly cased actions", () => {
    for (const value of ["account.exploded", "", "Account.Deactivated", 1, null]) {
      expect(auditActionSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("assertAuditDataSafe", () => {
  it("accepts plain data", () => {
    expect(() => {
      assertAuditDataSafe({ from: "member", to: "admin", count: 2, tags: ["a", { b: null }] });
    }).not.toThrow();
  });

  it.each(["password", "Secret", "apiToken", "passwordHash", "Authorization", "cookie"])(
    "rejects the key %s at any depth",
    (key) => {
      expect(() => {
        assertAuditDataSafe({ [key]: "x" });
      }).toThrow();
      expect(() => {
        assertAuditDataSafe({ outer: { [key]: "x" } });
      }).toThrow();
      expect(() => {
        assertAuditDataSafe({ list: [{ [key]: "x" }] });
      }).toThrow();
    },
  );

  it("names the key path and never contains the value", () => {
    try {
      assertAuditDataSafe({ change: { newPassword: "hunter2-hunter2" } });
      expect.unreachable();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain("change.newPassword");
      expect(message).not.toContain("hunter2");
    }
  });

  it("accepts data up to 8 KiB and rejects one byte more", () => {
    const overhead = JSON.stringify({ v: "" }).length;
    const exact = { v: "a".repeat(AUDIT_DATA_MAX_BYTES - overhead) };
    expect(() => {
      assertAuditDataSafe(exact);
    }).not.toThrow();
    expect(() => {
      assertAuditDataSafe({ v: exact.v + "a" });
    }).toThrow();
  });

  it("rejects values that are not JSON", () => {
    expect(() => {
      assertAuditDataSafe({ f: () => 1 });
    }).toThrow();
    expect(() => {
      assertAuditDataSafe({ n: 10n });
    }).toThrow();
  });
});
