import type { ApplicationStatus, LeadStatus } from "@/prisma/generated/prisma/enums";
import type { Permission } from "@/lib/auth/permissions";

/**
 * The three work sections (Telecalling, Counselling, Filing) share one list engine; only the tabs,
 * columns and row actions differ. Client-safe: the server builds its filters from these same tabs,
 * so a tab always shows exactly what its count says.
 */
export type LeadWorkView = "telecalling" | "counselling" | "filing";

export const LEAD_WORK_VIEWS = ["telecalling", "counselling", "filing"] as const satisfies readonly LeadWorkView[];

export type LeadWorkTab = {
  key: string;
  label: string;
  // Filters (none = "All").
  leadStatus?: readonly LeadStatus[];
  applicationStatus?: readonly ApplicationStatus[];
  openVisit?: true; // lead has a scheduled / confirmed visit
  openCallback?: true; // the telecaller promised to call back (open call-back task)
};

export const LEAD_WORK_CONFIG: Record<LeadWorkView, { title: string; description: string; permission: Permission; tabs: readonly LeadWorkTab[] }> = {
  telecalling: {
    title: "Telecalling",
    description: "Leads assigned to you for calling. Log every call and schedule visits.",
    permission: "TELECALLING_READ",
    tabs: [
      { key: "all", label: "All" },
      { key: "new", label: "New", leadStatus: ["NEW", "TELECALLERASSIGNED"] },
      { key: "callback", label: "Call back", openCallback: true },
      { key: "not_picked", label: "Not picked", leadStatus: ["NOT_PICKED"] },
      { key: "interested", label: "Interested", leadStatus: ["INTERESTED"] },
      { key: "just_info", label: "Just info", leadStatus: ["JUST_INFO"] },
      { key: "not_interested", label: "Not interested", leadStatus: ["NOT_INTERESTED"] },
      { key: "visit", label: "Visit", openVisit: true },
      { key: "rejected", label: "Rejected", leadStatus: ["REJECTED"] },
    ],
  },
  counselling: {
    title: "Counselling",
    description: "Leads assigned to you for counselling. Converted leads move to Filing.",
    permission: "COUNSELLING_READ",
    tabs: [
      { key: "all", label: "All" },
      { key: "new", label: "New", leadStatus: ["COUNSELORASSIGNED"] },
      { key: "counselling", label: "Counselling", leadStatus: ["COUNSELLING"] },
      { key: "cold", label: "Cold", leadStatus: ["COLD"] },
      { key: "converted", label: "Converted", leadStatus: ["CONVERTED"] },
      { key: "rejected", label: "Rejected", leadStatus: ["REJECTED"] },
    ],
  },
  filing: {
    title: "Filing",
    description: "Converted leads of your branch. Move each application through to the visa.",
    permission: "FILING_READ",
    tabs: [
      { key: "all", label: "All" },
      { key: "new", label: "New", applicationStatus: ["INTAKE"] },
      { key: "in_progress", label: "In progress", applicationStatus: ["IN_PROGRESS"] },
      { key: "ready", label: "Ready for submission", applicationStatus: ["READY_FOR_SUBMISSION"] },
      { key: "submitted", label: "Submitted", applicationStatus: ["SUBMITTED"] },
      { key: "visa_stamped", label: "Visa stamped", applicationStatus: ["VISA_STAMPED"] },
      { key: "cancelled", label: "Cancelled", applicationStatus: ["CANCELLED"] },
      { key: "denied", label: "Denied", applicationStatus: ["DENIED"] },
    ],
  },
};

export function isLeadWorkView(value: unknown): value is LeadWorkView {
  return typeof value === "string" && (LEAD_WORK_VIEWS as readonly string[]).includes(value);
}

/** Statuses while the lead is still with the telecaller (before a counsellor takes it). */
export const TELECALLING_PHASE: readonly LeadStatus[] = ["NEW", "TELECALLERASSIGNED", "NOT_PICKED", "INTERESTED", "JUST_INFO", "NOT_INTERESTED"];
/** Statuses a counsellor can still work (convert / cold / reject). */
export const COUNSELLING_PHASE: readonly LeadStatus[] = ["COUNSELORASSIGNED", "COUNSELLING", "COLD"];
/** Closed leads: no more calls, visits or reassignment. A returning client gets a new lead. */
export const CLOSED_LEAD_STATUSES: readonly LeadStatus[] = ["CONVERTED", "REJECTED"];
/** Visits that are still coming up. */
export const OPEN_VISIT_STATUSES = ["SCHEDULED", "CONFIRMED", "NOT_CONFIRMED"] as const;

// Call outcomes a telecaller can log, and the lead status each one sets (null = unchanged).
export const CALL_OUTCOMES = [
  { value: "NOT_PICKED", label: "Not picked", status: "NOT_PICKED" },
  { value: "INTERESTED", label: "Interested", status: "INTERESTED" },
  { value: "JUST_INFO", label: "Just info", status: "JUST_INFO" },
  { value: "NOT_INTERESTED", label: "Not interested", status: "NOT_INTERESTED" },
  { value: "CALLBACK_REQUESTED", label: "Call back later", status: null },
  { value: "WRONG_NUMBER", label: "Wrong number (reject)", status: "REJECTED" },
] as const;

export type CallOutcomeValue = (typeof CALL_OUTCOMES)[number]["value"];

// Outcomes that take a "call again at" time: required for a call back, optional after no answer.
export const CALLBACK_TIME_OUTCOMES: Partial<Record<CallOutcomeValue, "required" | "optional">> = {
  CALLBACK_REQUESTED: "required",
  NOT_PICKED: "optional",
};
// Furthest a call back can be planned.
export const MAX_CALLBACK_DAYS_AHEAD = 30;

export const REJECTION_REASONS = [
  { value: "FAKE", label: "Fake enquiry" },
  { value: "DUPLICATE", label: "Duplicate" },
  { value: "WRONG_NUMBER", label: "Wrong number" },
  { value: "OUT_OF_SCOPE", label: "Out of scope" },
  { value: "NOT_ELIGIBLE", label: "Not eligible" },
  { value: "OTHER", label: "Other" },
] as const;

/** One wording for lead statuses across tables, tabs and the profile. */
export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "New",
  TELECALLERASSIGNED: "Telecaller",
  NOT_PICKED: "Not picked",
  NOT_INTERESTED: "Not interested",
  INTERESTED: "Interested",
  JUST_INFO: "Just info",
  COUNSELORASSIGNED: "Counsellor",
  COUNSELLING: "Counselling",
  COLD: "Cold",
  CONVERTED: "Converted",
  REJECTED: "Rejected",
};

export function leadStatusLabel(status: string): string {
  return LEAD_STATUS_LABEL[status as LeadStatus] ?? status;
}

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  INTAKE: "New",
  IN_PROGRESS: "In progress",
  READY_FOR_SUBMISSION: "Ready for submission",
  SUBMITTED: "Submitted",
  VISA_STAMPED: "Visa stamped",
  CANCELLED: "Cancelled",
  DENIED: "Denied",
};
