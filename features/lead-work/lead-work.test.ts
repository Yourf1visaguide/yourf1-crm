import { describe, expect, it } from "vitest";

import { ROLE_PERMISSIONS } from "@/lib/auth/role-permission-mapping";

import { findTab, sectionWhere, tabWhere } from "./lead-work-filters";
import { leadActionSchema } from "./schemas";
import { CALL_OUTCOMES, LEAD_WORK_CONFIG, TELECALLING_PHASE } from "./views";

const me = { userId: "user-1", seesAll: false, branchId: "branch-1" };

describe("section scope (server decides who sees what)", () => {
  it("telecaller sees only their own active telecalling assignments in the branch", () => {
    expect(sectionWhere({ ...me, view: "telecalling" })).toEqual({
      AND: [{ branchId: "branch-1" }, { assignments: { some: { type: "TELECALLING", endedAt: null, assignedToId: "user-1" } } }],
    });
  });

  it("counsellor sees only their own counselling assignments", () => {
    const where = sectionWhere({ ...me, view: "counselling" });
    expect(JSON.stringify(where)).toContain('"assignedToId":"user-1"');
    expect(JSON.stringify(where)).toContain('"type":"COUNSELLING"');
  });

  it("admin sees everyone's assignments (no person filter)", () => {
    expect(JSON.stringify(sectionWhere({ ...me, view: "telecalling", seesAll: true }))).not.toContain("assignedToId");
  });

  it("filing sees every converted lead of the branch", () => {
    expect(sectionWhere({ ...me, view: "filing" })).toEqual({ AND: [{ branchId: "branch-1" }, { status: "CONVERTED" }] });
  });

  it("all-branches mode drops the branch filter", () => {
    expect(JSON.stringify(sectionWhere({ ...me, view: "filing", branchId: null }))).not.toContain("branchId");
  });
});

describe("tabs", () => {
  it("every section starts with an 'all' tab and unknown tabs fall back to it", () => {
    for (const config of Object.values(LEAD_WORK_CONFIG)) expect(config.tabs[0].key).toBe("all");
    expect(findTab("telecalling", "nope").key).toBe("all");
  });

  it("tab keys are unique per section", () => {
    for (const config of Object.values(LEAD_WORK_CONFIG)) {
      const keys = config.tabs.map((tab) => tab.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("builds status, visit and application filters", () => {
    expect(tabWhere(findTab("telecalling", "new"))).toEqual({ status: { in: ["NEW", "TELECALLERASSIGNED"] } });
    expect(JSON.stringify(tabWhere(findTab("telecalling", "visit")))).toContain("leadVisits");
    expect(tabWhere(findTab("filing", "submitted"))).toEqual({ originatedApplication: { is: { status: { in: ["SUBMITTED"] } } } });
    expect(tabWhere(findTab("counselling", "all"))).toEqual({});
  });
});

describe("rules", () => {
  it("call outcomes only set telecalling statuses (or reject)", () => {
    for (const outcome of CALL_OUTCOMES) {
      if (outcome.status) expect([...TELECALLING_PHASE, "REJECTED"]).toContain(outcome.status);
    }
  });

  it("only counsellors and admins can convert; Reception can assign", () => {
    expect(ROLE_PERMISSIONS.COUNSELOR).toContain("LEAD_CONVERT");
    expect(ROLE_PERMISSIONS.TELECALLER).not.toContain("LEAD_CONVERT");
    expect(ROLE_PERMISSIONS.RECEPTION).toContain("LEAD_ASSIGN");
    expect(ROLE_PERMISSIONS.TELECALLER).not.toContain("LEAD_ASSIGN");
    expect(ROLE_PERMISSIONS.COUNSELOR).not.toContain("LEAD_ASSIGN");
  });

  it("action schema rejects unknown actions and bad values", () => {
    expect(leadActionSchema.safeParse({ type: "log_call", outcome: "NOT_PICKED" }).success).toBe(true);
    expect(leadActionSchema.safeParse({ type: "log_call", outcome: "ANSWERED_BY_MAGIC" }).success).toBe(false);
    expect(leadActionSchema.safeParse({ type: "delete_lead" }).success).toBe(false);
    expect(leadActionSchema.safeParse({ type: "schedule_visit", promisedAt: "tomorrow" }).success).toBe(false);
    expect(leadActionSchema.safeParse({ type: "schedule_visit", promisedAt: "2026-12-02T05:30:00.000Z" }).success).toBe(true);
    expect(leadActionSchema.safeParse({ type: "log_call", outcome: "NOT_PICKED", note: "x".repeat(1001) }).success).toBe(false);
  });
});
