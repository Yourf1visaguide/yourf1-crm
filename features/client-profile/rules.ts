/**
 * Who sees and does what on the client profile. Pure and client-safe: the server computes the
 * rules for the signed-in person and sends them with the profile; the UI only follows them.
 * Every API checks the same rules again on the server.
 *
 * Agreed with the business (2026-12-01):
 * - Telecaller / counsellor (own leads): view + edit personal details, education, visa type. No passport,
 *   documents or credentials.
 * - Reception (branch): edit personal details; view education and passport; view/upload documents.
 *   No credentials.
 * - Filing (converted leads, whole Filing team of the branch): everything, incl. credentials.
 * - Admin: everything.
 */
import type { LeadStatus } from "@/prisma/generated/prisma/enums";
import type { ROLES } from "@/prisma/generated/prisma/enums";
import type { Permission } from "@/lib/auth/permissions";
import { ROLE_PERMISSIONS } from "@/lib/auth/role-permission-mapping";
import { CLOSED_LEAD_STATUSES } from "@/features/lead-work/views";

export const PROFILE_SECTIONS = ["personal", "background", "identity", "documents", "credentials"] as const;
export type ProfileSectionKey = (typeof PROFILE_SECTIONS)[number];

export type ProfileRules = {
  sections: Record<ProfileSectionKey, { view: boolean; edit: boolean }>;
  notes: { add: boolean; seeAll: boolean };
  actions: {
    assign: boolean; // telecaller and counsellor (open leads)
    changeCounsellor: boolean; // also on a converted lead, for an administrator
    startNewLead: boolean;
    logCall: boolean;
    scheduleVisit: boolean;
    counselling: boolean;
    convert: boolean;
    assignTeacher: boolean;
    changeTeacher: boolean; // change teacher / start date / course (Reception + Admin)
    urgentPrep: boolean; // Filing → Teaching ping when the language score blocks the file
    applicationStatus: boolean;
  };
};

export type Viewer = { id: string; roles: readonly ROLES[] };

export function can(roles: readonly ROLES[], permission: Permission) {
  return roles.some((role) => ROLE_PERMISSIONS[role]?.includes(permission));
}

export function isAdminRole(roles: readonly ROLES[]) {
  return roles.includes("ADMIN");
}

// ------------------------------------------------------------------------------ lead visibility

export type LeadForAccess = {
  id: string;
  status: LeadStatus;
  branchId: string | null;
  // Active assignments only.
  assignments: { type: "TELECALLING" | "COUNSELLING"; assignedToId: string }[];
};

/**
 * Can this person see this lead of the client? accessibleBranchIds: null = every branch.
 * Reception: any lead in their branches. Telecaller/counsellor: leads actively assigned to them.
 * Filing: converted leads in their branches. Admin: all.
 */
export function canViewLead(viewer: Viewer, accessibleBranchIds: string[] | null, lead: LeadForAccess): boolean {
  if (isAdminRole(viewer.roles)) return true;
  const inBranch = accessibleBranchIds === null || (lead.branchId !== null && accessibleBranchIds.includes(lead.branchId));
  if (!inBranch) return false;
  if (can(viewer.roles, "LEAD_READ_ALL")) return true;
  if (can(viewer.roles, "FILING_READ") && lead.status === "CONVERTED") return true;
  const mine = (type: "TELECALLING" | "COUNSELLING") => lead.assignments.some((row) => row.type === type && row.assignedToId === viewer.id);
  if (can(viewer.roles, "TELECALLING_READ") && mine("TELECALLING")) return true;
  if (can(viewer.roles, "COUNSELLING_READ") && mine("COUNSELLING")) return true;
  return false;
}

// ------------------------------------------------------------------------------ re-enquiry

export const FINISHED_APPLICATION_STATUSES = ["CANCELLED", "DENIED", "VISA_STAMPED"] as const;

/** A new lead may start only when the previous one is over: rejected, cold, or converted with a finished file. */
export function isLeadClosed(lead: { status: LeadStatus; applicationStatus: string | null }): boolean {
  if (lead.status === "REJECTED" || lead.status === "COLD") return true;
  return lead.status === "CONVERTED" && lead.applicationStatus !== null && (FINISHED_APPLICATION_STATUSES as readonly string[]).includes(lead.applicationStatus);
}

export function whyNewLeadBlocked(latest: { status: LeadStatus; applicationStatus: string | null } | null): string | null {
  if (!latest) return null;
  if (isLeadClosed(latest)) return null;
  if (latest.status === "CONVERTED") return "The current application is still in progress. A new lead can start when it is cancelled, denied or the visa is stamped.";
  return "This client already has an active lead. A new lead can start when it is rejected, cold or the application has finished.";
}

// ------------------------------------------------------------------------------ rules

export type RulesContext = {
  viewer: Viewer;
  // The lead shown on the profile (null = client without a visible lead).
  lead: { status: LeadStatus; assignments: LeadForAccess["assignments"] } | null;
  branchWritable: boolean;
  newLeadBlockedReason: string | null;
};

export function profileRules({ viewer, lead, branchWritable, newLeadBlockedReason }: RulesContext): ProfileRules {
  const roles = viewer.roles;
  const admin = isAdminRole(roles);
  const has = (permission: Permission) => can(roles, permission);
  const write = (allowed: boolean) => branchWritable && allowed;
  const assignedAs = (type: "TELECALLING" | "COUNSELLING") => Boolean(lead?.assignments.some((row) => row.type === type && row.assignedToId === viewer.id));
  const worker = (type: "TELECALLING" | "COUNSELLING", section: Permission) => admin || (has(section) && assignedAs(type));
  // Converted / rejected leads are closed: no calls, visits or reassignment (re-enquiry = new lead).
  const open = lead !== null && !CLOSED_LEAD_STATUSES.includes(lead.status);
  const assign = write(has("LEAD_ASSIGN") && open);

  return {
    sections: {
      personal: { view: true, edit: write(has("CLIENT_PERSONAL_UPDATE")) },
      background: { view: true, edit: write(has("CLIENT_BACKGROUND_UPDATE")) },
      identity: { view: has("CLIENT_IDENTITY_READ"), edit: write(has("CLIENT_IDENTITY_UPDATE")) },
      documents: { view: has("DOCUMENT_READ"), edit: write(has("DOCUMENT_UPLOAD")) },
      credentials: { view: has("CREDENTIAL_READ"), edit: write(has("CREDENTIAL_MANAGE")) },
    },
    notes: { add: write(has("CLIENT_NOTE_CREATE")), seeAll: admin },
    actions: {
      assign,
      changeCounsellor: assign || write(admin && lead?.status === "CONVERTED"),
      startNewLead: write(has("LEAD_CREATE") && newLeadBlockedReason === null),
      logCall: write(open && has("LEAD_UPDATE") && worker("TELECALLING", "TELECALLING_READ")),
      scheduleVisit: write(open && has("LEAD_UPDATE") && worker("TELECALLING", "TELECALLING_READ")),
      counselling: write(open && has("LEAD_UPDATE") && worker("COUNSELLING", "COUNSELLING_READ")),
      assignTeacher: write(lead?.status === "CONVERTED" && has("TEACHING_ASSIGN")),
      changeTeacher: write(lead?.status === "CONVERTED" && has("TEACHING_REASSIGN")),
      urgentPrep: write(lead?.status === "CONVERTED" && has("TEACHING_URGENT_PREP")),
      convert: write(open && has("LEAD_CONVERT") && worker("COUNSELLING", "COUNSELLING_READ")),
      applicationStatus: write(lead?.status === "CONVERTED" && has("APPLICATION_UPDATE") && (admin || has("FILING_READ"))),
    },
  };
}
