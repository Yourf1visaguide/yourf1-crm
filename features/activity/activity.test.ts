import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ROLE_PERMISSIONS } from "@/lib/auth/role-permission-mapping";

import {
  actionsInGroup,
  actionsWithSeverity,
  activityGroup,
  activitySeverity,
  activitySource,
  activityTitle,
  browserName,
  changeRows,
  describeActivity,
  emailHandle,
  otherDetails,
} from "./describe";

describe("activity sentences", () => {
  it("describes lead, employee and sign-in actions in plain words", () => {
    expect(describeActivity("LEAD_CONVERTED", {}, "LEAD-1")).toBe("converted LEAD-1");
    expect(describeActivity("LEAD_CALL_LOGGED", { outcome: "NOT_PICKED", fromStatus: "TELECALLERASSIGNED", toStatus: "NOT_PICKED" }, "LEAD-1")).toBe(
      "logged a call on LEAD-1: not picked (telecaller assigned → not picked)",
    );
    expect(describeActivity("EMPLOYEE_UPDATED", { changes: { employmentStatus: { from: "ACTIVE", to: "INACTIVE" } } }, "asha")).toBe(
      "updated asha (employment status)",
    );
    expect(describeActivity("LOGIN_FAILED", { identifier: "x@y.com" }, null)).toBe("failed to sign in as x@y.com");
    expect(activityTitle("EMPLOYEE_ROLES_CHANGED")).toBe("Changed employee role");
  });

  it("still shows unknown actions and bad metadata", () => {
    expect(describeActivity("SOMETHING_NEW", null, null)).toBe("something new (a record)");
    expect(describeActivity("LEAD_REJECTED", "not-an-object", "LEAD-2")).toBe("rejected LEAD-2 (?)");
    expect(activityTitle("SOMETHING_NEW")).toBe("Something new");
  });

  it("every action the code writes has a sentence and a group", () => {
    // Scan the source for audit action names so a new one cannot be forgotten on the Activity page.
    const files = [
      "features/lead-work/server/lead-actions.ts",
      "features/clients/services/lead-service.ts",
      "features/integrations/intake/lead-intake-service.ts",
      "features/users/services/employee-service.ts",
      "features/office-reports/services/office-report-service.tsx",
      "features/messaging/send-whatsapp-message.ts",
      "features/branch-integrations/services/branch-integration-service.ts",
      "features/notifications/server/notification-rules.ts",
      "lib/uploads/upload-service.ts",
      "lib/audit/auth-audit.ts",
      "app/api/users/bulk-deactive/route.ts",
      "app/api/users/[employeeId]/branch-access/route.ts",
      "app/api/conversations/[id]/route.ts",
      "features/branches/services/branch-service.ts",
      "features/client-profile/server/profile-sections.ts",
      "features/client-profile/server/profile-notes.ts",
      "features/client-profile/server/profile-new-lead.ts",
    ];
    const actionLine = new RegExp("\\baction:|\\brecord\\(");
    // Action names have an underscore (status values like "CLOSED" on the same line do not).
    const quotedName = new RegExp('"([A-Z]+_[A-Z_]+|LOGOUT)"', "g");
    const names = new Set<string>();
    for (const file of files) {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      // Lines that write an audit action: action: "X" / action: c ? "X" : "Y" / record("X", ...).
      for (const line of source.split(new RegExp("\\r?\\n"))) {
        if (!actionLine.test(line)) continue;
        for (const match of line.matchAll(quotedName)) names.add(match[1]);
      }
    }
    expect(names.size).toBeGreaterThan(25);
    for (const name of names) expect(activityGroup(name), name).not.toBeNull();
  });

  it("groups cover sign-in and employees", () => {
    expect(actionsInGroup("SIGN_IN")).toEqual(expect.arrayContaining(["LOGIN_SUCCEEDED", "LOGIN_FAILED", "LOGOUT"]));
    expect(actionsInGroup("PEOPLE")).toContain("EMPLOYEE_SALARY_CHANGED");
  });
});

describe("severity", () => {
  it("marks access, money and security changes as sensitive and failed sign-ins as failed", () => {
    expect(activitySeverity("EMPLOYEE_ROLES_CHANGED")).toBe("sensitive");
    expect(activitySeverity("EMPLOYEE_SALARY_CHANGED")).toBe("sensitive");
    expect(activitySeverity("LOGIN_FAILED")).toBe("failed");
    expect(activitySeverity("LEAD_CONVERTED")).toBe("normal");
    expect(actionsWithSeverity("failed")).toEqual(["LOGIN_FAILED"]);
  });
});

describe("people and source", () => {
  it("shows people by the part of the e-mail before @", () => {
    expect(emailHandle("asha.k@yourf1.in")).toBe("asha.k");
    expect(emailHandle(null)).toBe("unknown");
  });

  it("names the browser and source", () => {
    expect(browserName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36")).toBe("Chrome on Windows");
    expect(browserName("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1")).toBe("Safari on iOS");
    expect(activitySource({ userAgent: "x Edg/120 Windows", ip: "1.2.3.4" }, true)).toEqual({ label: "Web app", detail: "Edge on Windows", ip: "1.2.3.4" });
    expect(activitySource({ via: "META_WHATSAPP" }, false)).toMatchObject({ label: "Integration", detail: "Meta whatsapp" });
    expect(activitySource({}, false)).toMatchObject({ label: "System" });
  });
});

describe("before and after", () => {
  const labels = { user1: "asha", user2: "ravi", branch1: "Ludhiana", branch2: "Jalandhar" };

  it("shows employee changes with names for ids", () => {
    const rows = changeRows("EMPLOYEE_ROLES_CHANGED", { changes: { roles: { from: ["TELECALLER"], to: ["COUNSELOR", "RECEPTION"] }, branchId: { from: "branch1", to: "branch2" } } }, labels);
    expect(rows).toEqual([
      { field: "Roles", from: "Telecaller", to: "Counselor, Reception" },
      { field: "Branch", from: "Ludhiana", to: "Jalandhar" },
    ]);
  });

  it("shows status, assignee, salary and rule changes", () => {
    expect(changeRows("LEAD_ASSIGNED", { fromUserId: null, toUserId: "user2", fromStatus: "NEW", toStatus: "COUNSELORASSIGNED" }, labels)).toEqual([
      { field: "Status", from: "New", to: "Counselor assigned" },
      { field: "Assigned to", from: "—", to: "ravi" },
    ]);
    expect(changeRows("LEAD_CONVERTED", { fromStatus: "COUNSELLING" })).toEqual([{ field: "Status", from: "Counselling", to: "Converted" }]);
    expect(changeRows("EMPLOYEE_SALARY_CHANGED", { from: "25000", to: "30000" })).toEqual([{ field: "Monthly salary", from: "25000", to: "30000" }]);
    expect(changeRows("NOTIFICATION_RULE_UPDATED", { before: { enabled: true, priority: "NORMAL" }, after: { enabled: false, priority: "NORMAL" } })).toEqual([
      { field: "Enabled", from: "Yes", to: "No" },
    ]);
    expect(changeRows("LOGIN_SUCCEEDED", { method: "email" })).toEqual([]);
  });

  it("other details hide internal ids and request info", () => {
    const lines = otherDetails({ messageId: "abc", assignedToId: "user1", contentType: "TEXT", ip: "1.2.3.4", userAgent: "x", branchId: "branch1" }, labels);
    expect(lines).toEqual([
      ["Assigned to", "asha"],
      ["Content type", "Text"],
    ]);
  });
});

describe("access", () => {
  it("only admins read the activity log", () => {
    for (const [role, permissions] of Object.entries(ROLE_PERMISSIONS)) {
      expect(permissions.includes("AUDIT_LOG_READ"), role).toBe(role === "ADMIN");
    }
  });

  it("public sign-up is switched off", () => {
    const source = readFileSync(join(process.cwd(), "lib/auth.ts"), "utf8");
    expect(source).toContain('disabledPaths: ["/sign-up/email"]');
  });

  it("every audit write goes through writeAudit (branch, IP and browser are added there)", () => {
    // Only the shared helper, the sign-in hooks, the WhatsApp batch (built with auditData) and a
    // CLI script may create audit rows directly.
    const allowed = ["lib/audit/audit.ts", "lib/audit/auth-audit.ts", "features/messaging/send-whatsapp-message.ts", "scripts/normalize-client-phones.ts"];
    const files = [
      "features/branches/services/branch-service.ts",
      "features/branch-integrations/services/branch-integration-service.ts",
      "features/clients/services/lead-service.ts",
      "features/integrations/intake/lead-intake-service.ts",
      "features/notifications/server/notification-rules.ts",
      "features/users/services/employee-service.ts",
      "app/api/users/bulk-deactive/route.ts",
      "app/api/users/[employeeId]/branch-access/route.ts",
    ];
    for (const file of files) {
      expect(allowed).not.toContain(file);
      expect(readFileSync(join(process.cwd(), file), "utf8"), file).not.toMatch(/auditLog\.create/);
    }
  });
});
