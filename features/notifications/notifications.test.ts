import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NAVIGATION } from "@/components/app-sidebar/nav-config";
import { NOTIFICATION_EVENTS, isNotificationEventType } from "@/lib/notifications/catalogue";

import { contextLine, dueLabel, groupByDay } from "./format";
import { notificationActionSchema } from "./schemas";
import type { NotificationItem } from "./types";

const item = (overrides: Partial<NotificationItem>): NotificationItem => ({
  id: "n1",
  type: "LEAD_NEW",
  category: "LEADS",
  section: "CLIENTS",
  priority: "NORMAL",
  title: "New lead",
  message: "A new lead arrived.",
  context: null,
  link: null,
  dueAt: null,
  readAt: null,
  archivedAt: null,
  createdAt: new Date().toISOString(),
  ...overrides,
});

describe("notification formatting", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T10:00:00+05:30"));
  });
  afterEach(() => vi.useRealTimers());

  it("shows due / overdue deadlines", () => {
    expect(dueLabel("2026-12-01T12:00:00+05:30")).toEqual({ text: "Due in 2 hours", overdue: false });
    expect(dueLabel("2026-11-30T10:00:00+05:30")).toEqual({ text: "Overdue by 1 day", overdue: true });
    expect(dueLabel(null)).toBeNull();
  });

  it("builds the context line: student · lead code · amount · detail · branch", () => {
    expect(contextLine(item({ context: { studentName: "Rahul Sharma", leadCode: "LD-2048", branchName: "Ludhiana" } }))).toBe(
      "Rahul Sharma · LD-2048 · Ludhiana",
    );
    expect(contextLine(item({ context: null }))).toBeNull();
  });

  it("groups newest-first into Today / Yesterday / Earlier", () => {
    const groups = groupByDay([
      item({ id: "a", createdAt: "2026-12-01T09:00:00+05:30" }),
      item({ id: "b", createdAt: "2026-11-30T09:00:00+05:30" }),
      item({ id: "c", createdAt: "2026-11-20T09:00:00+05:30" }),
    ]);
    expect(groups.map((group) => [group.label, group.items.map((entry) => entry.id)])).toEqual([
      ["Today", ["a"]],
      ["Yesterday", ["b"]],
      ["Earlier", ["c"]],
    ]);
  });
});

describe("notification catalogue", () => {
  it("every sidebar badge used in the catalogue exists in the sidebar", () => {
    const sidebarBadges = new Set(NAVIGATION.flatMap((section) => section.items.map((entry) => entry.badge)).filter(Boolean));
    for (const definition of Object.values(NOTIFICATION_EVENTS)) {
      if (definition.section) expect(sidebarBadges).toContain(definition.section);
    }
  });

  it("recognises known event types only", () => {
    expect(isNotificationEventType("LEAD_NEW")).toBe(true);
    expect(isNotificationEventType("__proto__")).toBe(false);
    expect(isNotificationEventType("DROP_TABLE")).toBe(false);
  });
});

describe("notification actions input", () => {
  it("needs exactly one of ids or all", () => {
    expect(notificationActionSchema.safeParse({ action: "read", ids: ["a"] }).success).toBe(true);
    expect(notificationActionSchema.safeParse({ action: "clear", all: true }).success).toBe(true);
    expect(notificationActionSchema.safeParse({ action: "read" }).success).toBe(false);
    expect(notificationActionSchema.safeParse({ action: "read", ids: ["a"], all: true }).success).toBe(false);
    expect(notificationActionSchema.safeParse({ action: "drop", all: true }).success).toBe(false);
  });
});
