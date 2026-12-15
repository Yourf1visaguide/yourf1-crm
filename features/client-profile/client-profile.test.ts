import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { ROLES } from "@/prisma/generated/prisma/enums";

import { canViewLead, isLeadClosed, profileRules, whyNewLeadBlocked, type LeadForAccess } from "./rules";
import { identitySectionSchema, mentionedUsernames, personalSectionSchema } from "./schemas";

const lead = (overrides: Partial<LeadForAccess> = {}): LeadForAccess => ({ id: "l1", status: "COUNSELLING", branchId: "b1", assignments: [], ...overrides });
const viewer = (roles: ROLES[], id = "me") => ({ id, roles });

describe("who can open a lead on the profile", () => {
  it("telecaller and counsellor: only leads assigned to them", () => {
    const mine = lead({ assignments: [{ type: "TELECALLING", assignedToId: "me" }] });
    expect(canViewLead(viewer(["TELECALLER"]), ["b1"], mine)).toBe(true);
    expect(canViewLead(viewer(["TELECALLER"]), ["b1"], lead({ assignments: [{ type: "TELECALLING", assignedToId: "other" }] }))).toBe(false);
    expect(canViewLead(viewer(["COUNSELOR"]), ["b1"], mine)).toBe(false); // assigned as telecaller, not counsellor
    expect(canViewLead(viewer(["COUNSELOR"]), ["b1"], lead({ assignments: [{ type: "COUNSELLING", assignedToId: "me" }] }))).toBe(true);
  });

  it("filing: converted leads of their branch; reception: any lead of their branch", () => {
    expect(canViewLead(viewer(["FILING"]), ["b1"], lead({ status: "CONVERTED" }))).toBe(true);
    expect(canViewLead(viewer(["FILING"]), ["b1"], lead({ status: "COUNSELLING" }))).toBe(false);
    expect(canViewLead(viewer(["FILING"]), ["b2"], lead({ status: "CONVERTED" }))).toBe(false);
    expect(canViewLead(viewer(["RECEPTION"]), ["b1"], lead())).toBe(true);
    expect(canViewLead(viewer(["RECEPTION"]), ["b2"], lead())).toBe(false);
    expect(canViewLead(viewer(["ADMIN"]), [], lead({ branchId: "b9" }))).toBe(true);
    expect(canViewLead(viewer(["HR"]), null, lead())).toBe(false);
  });
});

describe("what each role sees and edits", () => {
  const rulesFor = (roles: ROLES[], assigned: "TELECALLING" | "COUNSELLING" | null = null, status: "COUNSELLING" | "CONVERTED" = "COUNSELLING") =>
    profileRules({
      viewer: viewer(roles),
      lead: { status, assignments: assigned ? [{ type: assigned, assignedToId: "me" }] : [] },
      branchWritable: true,
      newLeadBlockedReason: null,
    });

  it("telecaller = counsellor: personal, education, visa type; no passport, documents or credentials", () => {
    for (const rules of [rulesFor(["TELECALLER"], "TELECALLING"), rulesFor(["COUNSELOR"], "COUNSELLING")]) {
      expect(rules.sections.personal).toEqual({ view: true, edit: true });
      expect(rules.sections.background).toEqual({ view: true, edit: true });
      expect(rules.sections.identity.view).toBe(false);
      expect(rules.sections.documents.view).toBe(false);
      expect(rules.sections.credentials.view).toBe(false);
      expect(rules.actions.startNewLead).toBe(false);
      expect(rules.actions.assign).toBe(false);
      expect(rules.notes.add).toBe(true);
    }
    expect(rulesFor(["TELECALLER"], "TELECALLING").actions.logCall).toBe(true);
    expect(rulesFor(["COUNSELOR"], "COUNSELLING").actions.convert).toBe(true);
  });

  it("reception: edits personal, sees passport, uploads documents, assigns, starts new leads; no credentials", () => {
    const rules = rulesFor(["RECEPTION"]);
    expect(rules.sections.personal.edit).toBe(true);
    expect(rules.sections.background).toEqual({ view: true, edit: false });
    expect(rules.sections.identity).toEqual({ view: true, edit: false });
    expect(rules.sections.documents).toEqual({ view: true, edit: true });
    expect(rules.sections.credentials.view).toBe(false);
    expect(rules.actions.assign).toBe(true);
    expect(rules.actions.startNewLead).toBe(true);
  });

  it("filing: everything incl. credentials and application status", () => {
    const rules = rulesFor(["FILING"], null, "CONVERTED");
    for (const section of Object.values(rules.sections)) expect(section).toEqual({ view: true, edit: true });
    expect(rules.actions.applicationStatus).toBe(true);
    expect(rules.notes.seeAll).toBe(false);
  });

  it("offers Teaching assignment to the intake roles only after conversion", () => {
    expect(rulesFor(["RECEPTION"]).actions.assignTeacher).toBe(false);
    expect(rulesFor(["RECEPTION"], null, "CONVERTED").actions.assignTeacher).toBe(true);
    expect(rulesFor(["COUNSELOR"], "COUNSELLING", "CONVERTED").actions.assignTeacher).toBe(true);
    expect(rulesFor(["TELECALLER"], "TELECALLING", "CONVERTED").actions.assignTeacher).toBe(true);
    expect(rulesFor(["TEACHER"], null, "CONVERTED").actions.assignTeacher).toBe(false);
    expect(rulesFor(["FILING"], null, "CONVERTED").actions.assignTeacher).toBe(false);
    // Change teacher / dates: Reception + Admin only (owner's rule, 15 Dec).
    expect(rulesFor(["RECEPTION"], null, "CONVERTED").actions.changeTeacher).toBe(true);
    expect(rulesFor(["COUNSELOR"], "COUNSELLING", "CONVERTED").actions.changeTeacher).toBe(false);
    expect(rulesFor(["TELECALLER"], "TELECALLING", "CONVERTED").actions.changeTeacher).toBe(false);
    expect(rulesFor(["TEACHER"], null, "CONVERTED").actions.changeTeacher).toBe(false);
  });

  it("admin sees every note; an inactive branch makes everything read-only", () => {
    expect(rulesFor(["ADMIN"]).notes.seeAll).toBe(true);
    const readOnly = profileRules({ viewer: viewer(["ADMIN"]), lead: { status: "COUNSELLING", assignments: [] }, branchWritable: false, newLeadBlockedReason: null });
    expect(Object.values(readOnly.sections).every((section) => !section.edit)).toBe(true);
    expect(Object.values(readOnly.actions).every((allowed) => !allowed)).toBe(true);
    expect(readOnly.notes.add).toBe(false);
  });
});

describe("new lead for a returning client", () => {
  it("only after the previous lead is closed", () => {
    expect(isLeadClosed({ status: "REJECTED", applicationStatus: null })).toBe(true);
    expect(isLeadClosed({ status: "COLD", applicationStatus: null })).toBe(true);
    expect(isLeadClosed({ status: "CONVERTED", applicationStatus: "DENIED" })).toBe(true);
    expect(isLeadClosed({ status: "CONVERTED", applicationStatus: "VISA_STAMPED" })).toBe(true);
    expect(isLeadClosed({ status: "CONVERTED", applicationStatus: "SUBMITTED" })).toBe(false);
    expect(isLeadClosed({ status: "COUNSELLING", applicationStatus: null })).toBe(false);
    expect(whyNewLeadBlocked(null)).toBeNull();
    expect(whyNewLeadBlocked({ status: "INTERESTED", applicationStatus: null })).toMatch(/active lead/);
  });
});

describe("notes", () => {
  it("finds @username mentions, ignoring e-mail addresses and trailing dots", () => {
    expect(mentionedUsernames("Please call @asha.k and @Ravi_2. Thanks @asha.k")).toEqual(["asha.k", "ravi_2"]);
    expect(mentionedUsernames("mail me at someone@example.com")).toEqual([]);
    expect(mentionedUsernames("@ab is too short")).toEqual([]);
  });
});

describe("section input", () => {
  it("refuses markup in names and odd passport numbers", () => {
    const base = { givenName: "Asha", isPreviousVisaRefusal: false, currentAddress: null, permanentAddress: null };
    expect(personalSectionSchema.safeParse(base).success).toBe(true);
    expect(personalSectionSchema.safeParse({ ...base, givenName: "<img src=x>" }).success).toBe(false);
    expect(identitySectionSchema.safeParse({ nationalId: null, passport: { passportNumber: "P123<4" } }).success).toBe(false);
  });

  it("every profile write goes through a permission check and the audit", () => {
    for (const file of ["profile-sections.ts", "profile-notes.ts", "profile-new-lead.ts"]) {
      const source = readFileSync(join(process.cwd(), "features/client-profile/server", file), "utf8");
      expect(source, file).toContain("requireProfileAccess(");
      expect(source, file).toContain("writeAudit(");
      expect(source, file).toContain("assertProfileWritable(");
    }
  });
});
