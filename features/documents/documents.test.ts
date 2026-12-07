import { describe, expect, it } from "vitest";

import { STARTING_DOCUMENTS, newDocumentKey } from "./document-config";
import { documentListText, officeOpen, reminderDueAt } from "./reminder-rules";
import { addDocumentSchema, reviewDocumentSchema } from "./schemas";

const office = { weeklyOff: [0], shift: { start: "09:30", end: "18:30" } };

describe("missing-document reminders", () => {
  it("lists up to three documents, then '…and N more'", () => {
    expect(documentListText(["Passport"])).toBe("Passport");
    expect(documentListText(["Passport", "Photo"])).toBe("Passport and Photo");
    expect(documentListText(["A", "B", "C"])).toBe("A, B and C");
    expect(documentListText(["A", "B", "C", "D", "E"])).toBe("A, B, C and 2 more");
  });

  it("sends only in office hours on working days (IST)", () => {
    expect(officeOpen(new Date("2026-12-07T11:00:00+05:30"), office)).toBe(true); // Monday
    expect(officeOpen(new Date("2026-12-07T08:00:00+05:30"), office)).toBe(false); // before shift
    expect(officeOpen(new Date("2026-12-07T18:30:00+05:30"), office)).toBe(false); // shift over
    expect(officeOpen(new Date("2026-12-06T11:00:00+05:30"), office)).toBe(false); // Sunday off
  });

  it("is first due N days after tracking starts, then on the saved date", () => {
    const trackingStartedAt = new Date("2026-12-01T10:00:00Z");
    expect(reminderDueAt({ trackingStartedAt, nextReminderAt: null }, 5).toISOString()).toBe("2026-12-06T10:00:00.000Z");
    const saved = new Date("2026-12-20T10:00:00Z");
    expect(reminderDueAt({ trackingStartedAt, nextReminderAt: saved }, 5)).toBe(saved);
  });
});

describe("document list", () => {
  it("starting lists have unique keys, prefixed by visa type", () => {
    const keys = [...STARTING_DOCUMENTS.STUDY, ...STARTING_DOCUMENTS.TOURIST].map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(STARTING_DOCUMENTS.STUDY.every((item) => item.key.startsWith("study."))).toBe(true);
    expect(STARTING_DOCUMENTS.TOURIST.every((item) => item.key.startsWith("tourist."))).toBe(true);
  });

  it("new keys never collide with the starting list", () => {
    const key = newDocumentKey("study");
    expect(key).toMatch(/^study\.[a-f0-9]{10}$/);
    expect(STARTING_DOCUMENTS.STUDY.some((item) => item.key === key)).toBe(false);
  });
});

describe("document requests", () => {
  it("a rejection or 'not required' needs a reason; 'missing' does not", () => {
    expect(reviewDocumentSchema.safeParse({ action: "reject", reason: "" }).success).toBe(false);
    expect(reviewDocumentSchema.safeParse({ action: "reject", reason: "Blurry photo" }).success).toBe(true);
    expect(reviewDocumentSchema.safeParse({ action: "not_required", reason: "" }).success).toBe(false);
    expect(reviewDocumentSchema.safeParse({ action: "missing" }).success).toBe(true);
    expect(reviewDocumentSchema.safeParse({ action: "delete" }).success).toBe(false);
  });

  it("an 'Other' document must say what it is and why", () => {
    expect(addDocumentSchema.safeParse({ kind: "other", leadId: "lead1", name: "Affidavit", otherDetails: "" }).success).toBe(false);
    expect(addDocumentSchema.safeParse({ kind: "other", leadId: "lead1", name: "Affidavit", otherDetails: "Gap year explanation" }).success).toBe(true);
    expect(addDocumentSchema.safeParse({ kind: "from_list", leadId: "../x" }).success).toBe(false);
  });
});
