/**
 * Turns audit rows into readable text for the Activity page: a short title ("Converted lead"), a
 * sentence ("converted LEAD-..."), a severity, and Before → After rows.
 * Client-safe and pure (unit-tested). New audit actions: add one line to ACTIONS; unknown ones
 * still show, as a readable version of their code.
 */

import { credentialTitle } from "@/features/applications/visa-types";

export type ActivityGroup = "LEADS" | "APPLICATIONS" | "TEACHING" | "PEOPLE" | "SIGN_IN" | "MESSAGES" | "SETTINGS" | "OFFICE";
export type ActivitySeverity = "normal" | "sensitive" | "failed";

export const ACTIVITY_GROUP_LABEL: Record<ActivityGroup, string> = {
  LEADS: "Leads",
  APPLICATIONS: "Applications",
  TEACHING: "Teaching",
  PEOPLE: "Employees",
  SIGN_IN: "Sign-in",
  MESSAGES: "Messages & files",
  SETTINGS: "Branches & settings",
  OFFICE: "Office reports",
};

export const SEVERITY_LABEL: Record<ActivitySeverity, string> = { normal: "Normal", sensitive: "Sensitive", failed: "Failed" };

type Meta = Record<string, unknown>;
type Describer = (meta: Meta, target: string) => string;
type ActionInfo = { group: ActivityGroup; title: string; text: Describer; severity?: ActivitySeverity };

// {target} = the resolved name of the record (lead code, employee, branch name...).
// severity: "sensitive" = access, money, security or bulk changes an admin should review.
const ACTIONS: Record<string, ActionInfo> = {
  // Leads
  LEAD_CREATED: {
    group: "LEADS",
    title: "Created lead",
    text: (m, t) =>
      m.via ? `received lead ${t} from ${words(m.via)}` : m.reEnquiry ? `started new lead ${t} for a returning client${m.previousLeadCode ? ` (after ${m.previousLeadCode})` : ""}` : `created lead ${t}`,
  },
  CLIENT_PROFILE_UPDATED: { group: "LEADS", title: "Updated client profile", text: (m, t) => `updated the ${typeof m.sectionLabel === "string" ? m.sectionLabel : "details"} of ${t}` },
  CLIENT_IDENTITY_UPDATED: { group: "LEADS", title: "Updated passport / ID", severity: "sensitive", text: (_m, t) => `updated the passport & ID details of ${t}` },
  CREDENTIAL_CREATED: { group: "LEADS", title: "Added a credential", severity: "sensitive", text: (m, t) => `added the ${credentialName(m)} credential for ${t}` },
  CREDENTIAL_UPDATED: {
    group: "LEADS",
    title: "Changed a credential",
    severity: "sensitive",
    text: (m, t) => `changed the ${credentialName(m)} credential for ${t}${m.passwordChanged ? " (new password)" : ""}`,
  },
  CREDENTIAL_DELETED: { group: "LEADS", title: "Deleted a credential", severity: "sensitive", text: (m, t) => `deleted the ${credentialName(m)} credential of ${t}` },
  CREDENTIAL_REVEALED: { group: "LEADS", title: "Revealed a password", severity: "sensitive", text: (m, t) => `revealed the ${credentialName(m)} password of ${t}` },
  CLIENT_NOTE_ADDED: { group: "LEADS", title: "Added a note", text: (m, t) => `added a note on ${t}${Number(m.mentions) > 0 ? ` mentioning ${m.mentions} colleague(s)` : ""}${m.followUpAssigneeId ? " with a follow-up" : ""}` },
  CLIENT_NOTE_HIDDEN: { group: "LEADS", title: "Removed a note", text: (_m, t) => `removed a note on ${t}` },
  FOLLOW_UP_COMPLETED: { group: "LEADS", title: "Finished a follow-up", text: (_m, t) => `finished a follow-up on ${t}` },
  FOLLOW_UP_REOPENED: { group: "LEADS", title: "Reopened a follow-up", text: (_m, t) => `reopened a follow-up on ${t}` },
  LEAD_CALL_LOGGED: {
    group: "LEADS",
    title: "Logged a call",
    text: (m, t) =>
      `logged a call on ${t}: ${words(m.outcome)}${statusChange(m)}${m.callbackAt ? `, call back${when(m.callbackAt)}` : ""}${m.proof ? (m.proofReused ? " (screenshot reused from an earlier call)" : " (with screenshot)") : ""}`,
  },
  CALL_TASK_SNOOZED: { group: "LEADS", title: "Snoozed a due call", text: (m, t) => `snoozed a due call on ${t}${Number(m.snoozeCount) > 1 ? ` (${m.snoozeCount} times)` : ""}` },
  CALL_TASK_ESCALATED: {
    group: "LEADS",
    title: "Call not handled in time",
    severity: "sensitive",
    text: (m, t) => `${m.absent ? "telecaller absent: " : ""}${words(m.taskType)} on ${t} was escalated${typeof m.telecaller === "string" ? ` (${m.telecaller})` : ""}`,
  },
  LEAD_VISIT_SCHEDULED: { group: "LEADS", title: "Scheduled a visit", text: (m, t) => `scheduled a visit for ${t}${when(m.promisedAt)}` },
  LEAD_VISIT_RESCHEDULED: { group: "LEADS", title: "Rescheduled a visit", text: (m, t) => `rescheduled the visit of ${t}${when(m.promisedAt)}` },
  LEAD_VISIT_UPDATED: { group: "LEADS", title: "Updated a visit", text: (m, t) => `marked the visit of ${t} as ${words(m.toStatus)}` },
  LEAD_ASSIGNED: { group: "LEADS", title: "Assigned lead", text: (m, t) => `assigned ${t} for ${words(m.assignmentType)}` },
  LEAD_REASSIGNED: { group: "LEADS", title: "Reassigned lead", text: (m, t) => `reassigned ${t} for ${words(m.assignmentType)}` },
  LEAD_STATUS_CHANGED: { group: "LEADS", title: "Changed lead status", text: (m, t) => `moved ${t}${statusChange(m)}` },
  CONVERSATION_ROUTED: { group: "MESSAGES", title: "Routed a chat", text: (m, t) => `routed the WhatsApp chat of ${t} to ${words(m.department)}` },
  CONVERSATION_ROUTE_CLEARED: { group: "MESSAGES", title: "Cleared chat routing", text: (m, t) => `cleared the ${words(m.department)} routing on the chat of ${t}` },
  CONVERSATION_NOTE_ADDED: { group: "MESSAGES", title: "Internal note on a chat", text: (m, t) => `added an internal note on the chat of ${t}${m.answeredFor ? ` (answer for ${words(m.answeredFor)})` : ""}` },
  CONVERSATION_TAGS_CHANGED: { group: "MESSAGES", title: "Changed chat tags", text: (m, t) => `changed the tags on the chat of ${t} to ${m.to ?? "none"}` },
  CONVERSATION_SLA_BREACHED: { group: "MESSAGES", title: "Student waiting for a reply", severity: "sensitive", text: (_m, t) => `no staff reply in time on the chat of ${t}; Admin alerted` },
  LEAD_COUNSELLING_CONTINUED: { group: "LEADS", title: "Counselling check-in", text: (_m, t) => `confirmed ${t} is still in counselling` },
  LEAD_REJECTED: { group: "LEADS", title: "Rejected lead", text: (m, t) => `rejected ${t} (${words(m.reason)})` },
  LEAD_CONVERTED: { group: "LEADS", title: "Converted lead", text: (_m, t) => `converted ${t}` },
  CLIENT_PHONES_NORMALIZED: { group: "LEADS", title: "Cleaned phone numbers", severity: "sensitive", text: (m) => `normalised ${m.changed ?? 0} client phone number(s)` },

  // Applications
  APPLICATION_STATUS_CHANGED: { group: "APPLICATIONS", title: "Changed application status", text: (m, t) => `moved the application of ${t}${statusChange(m)}` },
  DOCUMENT_UPLOADED: {
    group: "APPLICATIONS",
    title: "Uploaded a document",
    text: (m, t) => `uploaded ${documentName(m)} for ${t}${Number(m.versionNo) > 1 ? ` (version ${m.versionNo})` : ""}`,
  },
  DOCUMENT_VERIFIED: { group: "APPLICATIONS", title: "Verified a document", text: (m, t) => `verified ${documentName(m)} of ${t}` },
  DOCUMENT_REJECTED: { group: "APPLICATIONS", title: "Rejected a document", text: (m, t) => `rejected ${documentName(m)} of ${t}${reasonText(m)}` },
  DOCUMENT_MARKED_MISSING: { group: "APPLICATIONS", title: "Marked a document missing", text: (m, t) => `marked ${documentName(m)} of ${t} as missing${reasonText(m)}` },
  DOCUMENT_NOT_REQUIRED: { group: "APPLICATIONS", title: "Marked a document not required", text: (m, t) => `marked ${documentName(m)} of ${t} as not required${reasonText(m)}` },
  DOCUMENT_REOPENED: { group: "APPLICATIONS", title: "Reopened a document", text: (m, t) => `reopened ${documentName(m)} of ${t}` },
  DOCUMENT_OTHER_ADDED: { group: "APPLICATIONS", title: "Added another document", text: (m, t) => `added ${documentName(m)} to the checklist of ${t}${reasonText(m)}` },
  DOCUMENTS_ADDED_FROM_LIST: { group: "APPLICATIONS", title: "Added documents from the list", text: (m, t) => `added ${m.added ?? "?"} document(s) from the list to ${t}` },

  // Teaching (the private progress notes and the scores are never in the audit data)
  TEACHING_ASSIGNED: { group: "TEACHING", title: "Assigned a teacher", text: (m, t) => `assigned ${t} to a teacher for ${m.courseType ?? "language"} preparation${m.startDate ? ` from ${m.startDate}` : ""}` },
  TEACHING_ATTENDANCE_RECORDED: { group: "TEACHING", title: "Recorded attendance", text: (m, t) => m.attendance === "OFF"
    ? `marked ${m.date ?? "a day"} as no class (off day) for ${t}`
    : `marked ${t} ${m.attendance ? words(m.attendance) : "attendance"}${m.date ? ` on ${m.date}` : ""}` },
  TEACHING_DISCIPLINE_FLAGGED: { group: "TEACHING", title: "Discipline flag", text: (m, t) => `${m.flagged === false ? "removed the discipline flag of" : "flagged"} ${t}${m.date ? ` on ${m.date}` : ""}` },
  TEACHING_PROGRESS_RECORDED: { group: "TEACHING", title: "Wrote a private progress log", text: (m, t) => `wrote a private progress log for ${t}${m.date ? ` (${m.date})` : ""}` },
  TEACHING_MOCK_TEST_RECORDED: { group: "TEACHING", title: "Recorded a mock test", text: (m, t) => `recorded a mock test for ${t}${m.date ? ` (${m.date})` : ""}` },
  TEACHING_MOCK_TEST_DELETED: { group: "TEACHING", title: "Deleted a mock test", text: (_m, t) => `deleted a mock test of ${t}` },
  TEACHING_TARGET_SET: { group: "TEACHING", title: "Set the target score", text: (_m, t) => `set the target score of ${t}` },
  TEACHING_EXAM_BOOKED: { group: "TEACHING", title: "Booked the language exam", text: (m, t) => `booked the ${m.exam ?? "language"} exam of ${t}${m.date ? ` for ${m.date}` : ""}` },
  TEACHING_SPRINT_UPDATED: { group: "TEACHING", title: "Changed a Teaching sprint", text: (m, t) => [
    m.toTeacher ? `moved ${t} from ${m.fromTeacher ?? "a teacher"} to ${m.toTeacher}` : `changed the sprint of ${t}`,
    m.toStartDate ? `start ${m.fromStartDate ?? "?"} → ${m.toStartDate}` : null,
    m.toCourse ? `course ${m.fromCourse ?? "?"} → ${m.toCourse}` : null,
  ].filter(Boolean).join(", ") },
  TEACHING_SPRINT_STOPPED: { group: "TEACHING", title: "Stopped a Teaching sprint", text: (m, t) => `stopped the language sprint of ${t}${m.reason ? ` (${String(m.reason)})` : ""}` },
  TEACHING_SPRINT_RESUMED: { group: "TEACHING", title: "Resumed a Teaching sprint", text: (_m, t) => `resumed the language sprint of ${t}` },
  TEACHING_URGENT_PREP_SENT: { group: "TEACHING", title: "Sent an urgent prep request", severity: "sensitive", text: (m, t) => `asked Teaching for urgent prep for ${t}${reasonText(m)}` },
  TEACHING_TASK_COMPLETED: { group: "TEACHING", title: "Finished a Teaching action", text: (m, t) => `finished a Teaching action (${words(m.taskType)}) for ${t}` },

  // Employees
  EMPLOYEE_CREATED: { group: "PEOPLE", title: "Created employee", severity: "sensitive", text: (_m, t) => `created the account of ${t}` },
  EMPLOYEE_UPDATED: { group: "PEOPLE", title: "Updated employee", text: (m, t) => `updated ${t} (${changedFields(m)})` },
  EMPLOYEE_ROLES_CHANGED: { group: "PEOPLE", title: "Changed employee role", severity: "sensitive", text: (m, t) => `changed the roles of ${t} (${changedFields(m)})` },
  EMPLOYEE_PASSWORD_RESET: { group: "PEOPLE", title: "Reset a password", severity: "sensitive", text: (_m, t) => `reset the password of ${t}` },
  EMPLOYEE_DEACTIVATED: { group: "PEOPLE", title: "Deactivated employee", severity: "sensitive", text: (_m, t) => `deactivated ${t}` },
  EMPLOYEE_SALARY_CHANGED: { group: "PEOPLE", title: "Changed salary", severity: "sensitive", text: (_m, t) => `changed the salary of ${t}` },
  EMPLOYEE_SCHEDULE_CHANGED: { group: "PEOPLE", title: "Changed work hours", text: (m, t) => `changed the work hours of ${t} to ${m.to ?? "?"}` },
  EMPLOYEE_BRANCH_ACCESS_UPDATED: { group: "PEOPLE", title: "Changed branch access", severity: "sensitive", text: (_m, t) => `changed the branch access of ${t}` },

  // Sign-in
  LOGIN_SUCCEEDED: { group: "SIGN_IN", title: "Signed in", text: () => "signed in" },
  LOGIN_FAILED: { group: "SIGN_IN", title: "Failed sign-in", severity: "failed", text: (m) => `failed to sign in${m.identifier ? ` as ${m.identifier}` : ""}` },
  LOGOUT: { group: "SIGN_IN", title: "Signed out", text: () => "signed out" },
  PASSWORD_CHANGED: { group: "SIGN_IN", title: "Changed own password", severity: "sensitive", text: () => "changed their password" },

  // Messages & files
  WHATSAPP_MESSAGE_SENT: { group: "MESSAGES", title: "Sent WhatsApp message", text: (m, t) => `sent a WhatsApp ${words(m.contentType)} message to ${t}${m.automatic ? " (automatic)" : ""}` },
  CONVERSATION_CLOSED: { group: "MESSAGES", title: "Closed conversation", text: (_m, t) => `closed the conversation with ${t}` },
  CONVERSATION_REOPENED: { group: "MESSAGES", title: "Reopened conversation", text: (_m, t) => `reopened the conversation with ${t}` },
  // Staff chat: only the fact is recorded, never the message text (chats are private).
  CHAT_MESSAGE_EDITED: { group: "MESSAGES", title: "Edited a chat message", text: () => "edited one of their chat messages" },
  CHAT_MESSAGE_DELETED: { group: "MESSAGES", title: "Deleted a chat message", text: (m) => `deleted one of their chat messages${m.hadFile ? " (with a file)" : ""}` },
  FILE_UPLOADED: { group: "MESSAGES", title: "Uploaded a file", text: (m) => `uploaded a file (${words(m.purpose)})` },
  FILE_DELETED: { group: "MESSAGES", title: "Deleted a file", severity: "sensitive", text: (m) => `deleted a file (${words(m.purpose)})` },

  // Branches & settings
  BRANCH_CREATED: { group: "SETTINGS", title: "Created branch", text: (_m, t) => `created branch ${t}` },
  BRANCH_UPDATED: { group: "SETTINGS", title: "Updated branch", text: (_m, t) => `updated branch ${t}` },
  BRANCH_DELETED: { group: "SETTINGS", title: "Deleted branch", severity: "sensitive", text: (_m, t) => `deleted branch ${t}` },
  BRANCH_ACTIVATED: { group: "SETTINGS", title: "Activated branch", text: (_m, t) => `activated branch ${t}` },
  BRANCH_DEACTIVATED: { group: "SETTINGS", title: "Deactivated branch", severity: "sensitive", text: (_m, t) => `deactivated branch ${t}` },
  INTEGRATION_CREATED: { group: "SETTINGS", title: "Added integration", severity: "sensitive", text: (m) => `added the ${words(m.provider)} integration ${m.displayName ?? ""}`.trim() },
  INTEGRATION_UPDATED: { group: "SETTINGS", title: "Updated integration", severity: "sensitive", text: (m) => `updated the ${words(m.provider)} integration ${m.displayName ?? ""}`.trim() },
  INTEGRATION_DELETED: { group: "SETTINGS", title: "Removed integration", severity: "sensitive", text: (m) => `removed the ${words(m.provider)} integration ${m.displayName ?? ""}`.trim() },
  SETTING_UPDATED: {
    group: "SETTINGS",
    title: "Changed a setting",
    severity: "sensitive",
    text: (m) => {
      const name = `"${typeof m.label === "string" ? m.label : "?"}"`;
      const where = typeof m.branchName === "string" ? ` for ${m.branchName}` : " for the company";
      if (!m.reset) return `changed the setting ${name}${where}`;
      return typeof m.branchName === "string" ? `set ${name} for ${m.branchName} back to the company default` : `reset ${name} to its default`;
    },
  },
  INBOUND_EVENT_REPROCESSED: { group: "SETTINGS", title: "Reprocessed inbound event", text: () => "reprocessed an inbound event" },
  DOCUMENT_LIST_ITEM_ADDED: { group: "SETTINGS", title: "Added a document to the list", text: (m) => `added "${m.name ?? "?"}" to the ${m.visaType ?? ""} document list${m.alertWhenMissing ? " (alert when missing)" : ""}` },
  DOCUMENT_LIST_ITEM_UPDATED: { group: "SETTINGS", title: "Changed a listed document", text: (m) => `changed "${m.name ?? "?"}" in the ${m.visaType ?? ""} document list (${changedFields(m)})` },
  DOCUMENT_LIST_ITEM_DELETED: { group: "SETTINGS", title: "Removed a listed document", severity: "sensitive", text: (m) => `removed "${m.name ?? "?"}" from the ${m.visaType ?? ""} document list` },
  DOCUMENT_LIST_REORDERED: { group: "SETTINGS", title: "Reordered the document list", text: (m) => `reordered the ${m.visaType ?? ""} document list` },
  DOCUMENT_LIST_LOADED: { group: "SETTINGS", title: "Loaded suggested documents", text: (m) => `added ${m.added ?? 0} suggested document(s) to the ${m.visaType ?? ""} list` },
  NOTIFICATION_RULE_UPDATED: { group: "SETTINGS", title: "Changed notification rule", severity: "sensitive", text: (_m, t) => `changed the notification rule "${t}"` },

  // Office
  OFFICE_REPORT_SUBMITTED: {
    group: "OFFICE",
    title: "Submitted office report",
    text: (m) => `submitted the ${m.session ? `${words(m.session)} ` : ""}office report for ${m.reportDate ?? "the day"}${Number(m.issues) > 0 ? ` (${m.issues} issue(s))` : ""}`,
  },
  OFFICE_REPORT_EDITED: {
    group: "OFFICE",
    title: "Corrected office report",
    text: (m) => `corrected the ${m.session ? `${words(m.session)} ` : ""}office report for ${m.reportDate ?? "the day"}${Array.isArray(m.changes) && m.changes.length > 0 ? ` (${m.changes.length} item(s) changed)` : ""}`,
  },
  OFFICE_ISSUE_RESOLVED: { group: "OFFICE", title: "Resolved office issue", text: (m) => `resolved the office issue "${typeof m.label === "string" ? m.label : "?"}"` },
};

// Enum values that are two words written together.
const JOINED_WORDS: Record<string, string> = {
  TELECALLERASSIGNED: "telecaller assigned",
  COUNSELORASSIGNED: "counselor assigned",
};

/** "WRONG_NUMBER" -> "wrong number". */
export function words(value: unknown): string {
  if (typeof value !== "string" || !value) return "?";
  return JOINED_WORDS[value] ?? value.replaceAll("_", " ").toLowerCase();
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function statusChange(meta: Meta) {
  const from = meta.fromStatus;
  const to = meta.toStatus;
  if (!to || from === to) return "";
  return from ? ` (${words(from)} → ${words(to)})` : ` (→ ${words(to)})`;
}

function formatIst(date: Date) {
  return date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** "VFS Global" / "UCAS portal": the account named in a credential audit row (never a secret). */
function credentialName(meta: Meta) {
  const kind = typeof meta.kind === "string" ? meta.kind : "OTHER";
  const label = typeof meta.label === "string" ? meta.label : "";
  return credentialTitle(kind as Parameters<typeof credentialTitle>[0], label);
}

/** "the Passport" for document audit rows. */
function documentName(meta: Meta) {
  return typeof meta.document === "string" ? `"${meta.document}"` : "a document";
}

function reasonText(meta: Meta) {
  return typeof meta.reason === "string" && meta.reason ? ` (${meta.reason})` : "";
}

function when(value: unknown) {
  if (typeof value !== "string") return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return ` on ${date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`;
}

/** "employmentStatus" -> "Employment status"; "assignedToId" -> "Assigned to". */
export function fieldLabel(key: string) {
  // "currentAddress.city" -> "Current address city"
  return capitalize(words(key.replace(/Ids?$/, "").replaceAll(".", "_").replace(/([a-z])([A-Z])/g, "$1_$2")));
}

function changedFields(meta: Meta) {
  const changes = meta.changes;
  if (!changes || typeof changes !== "object") return "details";
  const keys = Object.keys(changes);
  return keys.length ? keys.map((key) => fieldLabel(key).toLowerCase()).join(", ") : "details";
}

function asMeta(metadata: unknown): Meta {
  return metadata && typeof metadata === "object" && !Array.isArray(metadata) ? (metadata as Meta) : {};
}

export function activityGroup(action: string): ActivityGroup | null {
  return ACTIONS[action]?.group ?? null;
}

export function actionsInGroup(group: ActivityGroup): string[] {
  return Object.entries(ACTIONS)
    .filter(([, info]) => info.group === group)
    .map(([action]) => action);
}

export function activitySeverity(action: string): ActivitySeverity {
  return ACTIONS[action]?.severity ?? "normal";
}

export function actionsWithSeverity(severity: Exclude<ActivitySeverity, "normal">): string[] {
  return Object.entries(ACTIONS)
    .filter(([, info]) => info.severity === severity)
    .map(([action]) => action);
}

/** Short title for the Action column ("Converted lead"). */
export function activityTitle(action: string): string {
  return ACTIONS[action]?.title ?? capitalize(words(action));
}

/** The sentence after the person's name, e.g. "converted LEAD-20261201-AB12CD34". */
export function describeActivity(action: string, metadata: unknown, target: string | null): string {
  const info = ACTIONS[action];
  const label = target ?? "a record";
  return info ? info.text(asMeta(metadata), label) : `${words(action)} (${label})`;
}

// ---------------------------------------------------------------------------
// People, source
// ---------------------------------------------------------------------------

/** Names repeat, e-mails do not: people are shown by the part before "@" ("asha.k"). */
export function emailHandle(email: string | null | undefined): string {
  if (!email) return "unknown";
  const at = email.indexOf("@");
  return at > 0 ? email.slice(0, at) : email;
}

/** A person as shown everywhere: their username (set from the e-mail), else the e-mail handle. */
export function personHandle(person: { username?: string | null; email?: string | null } | null | undefined): string {
  return person?.username || emailHandle(person?.email);
}

const ROLE_LABEL: Record<string, string> = {
  ADMIN: "Admin",
  RECEPTION: "Reception",
  TELECALLER: "Telecaller",
  COUNSELOR: "Counsellor",
  TEACHER: "Teacher",
  FILING: "Filing",
  FINANCE: "Finance",
  MARKETING: "Marketing",
  HR: "HR",
};

export function roleLabel(role: string) {
  return ROLE_LABEL[role] ?? capitalize(words(role));
}

/** "Chrome on Windows" from a user agent. */
export function browserName(userAgent: string): string {
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "Browser";
  const os = /Windows/.test(userAgent)
    ? "Windows"
    : /Android/.test(userAgent)
      ? "Android"
      : /iPhone|iPad/.test(userAgent)
        ? "iOS"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : null;
  return os ? `${browser} on ${os}` : browser;
}

/** Where the change came from: the web app (browser), an integration, or the system (jobs). */
export function activitySource(metadata: unknown, hasActor: boolean): { label: string; detail: string | null; ip: string | null } {
  const meta = asMeta(metadata);
  const ip = typeof meta.ip === "string" ? meta.ip : null;
  if (typeof meta.userAgent === "string" && meta.userAgent) return { label: "Web app", detail: browserName(meta.userAgent), ip };
  if (meta.via) return { label: "Integration", detail: capitalize(words(meta.via)), ip };
  if (!hasActor) return { label: "System", detail: "Automatic", ip };
  return { label: "Not recorded", detail: null, ip };
}

// ---------------------------------------------------------------------------
// Before → After, other details
// ---------------------------------------------------------------------------

/** id -> readable name (people by e-mail handle, branches by name), sent by the API per page. */
export type ActivityLabels = Record<string, string>;
export type ChangeRow = { field: string; from: string; to: string };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ENUM_VALUE = /^[A-Z][A-Z0-9_]+$/;

/** A metadata value as text: ids become names, enums become words, dates IST. */
export function displayValue(value: unknown, labels: ActivityLabels = {}): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.length ? value.map((item) => displayValue(item, labels)).join(", ") : "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    if (labels[value]) return labels[value];
    if (ISO_DATE.test(value)) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return formatIst(date);
    }
    if (ENUM_VALUE.test(value)) return capitalize(words(value));
    return value;
  }
  return JSON.stringify(value);
}

const STATUS_AFTER: Record<string, string> = { LEAD_REJECTED: "REJECTED", LEAD_CONVERTED: "CONVERTED" };
const FROM_TO_FIELD: Record<string, string> = { EMPLOYEE_SALARY_CHANGED: "Monthly salary", EMPLOYEE_SCHEDULE_CHANGED: "Work hours" };

// Keys shown elsewhere (Before → After, branch, IP / source, record) and not repeated in "Other details".
const SHOWN_ELSEWHERE = new Set([
  "changes",
  "before",
  "after",
  "fromStatus",
  "toStatus",
  "fromUserId",
  "toUserId",
  "promisedAt",
  "previousPromisedAt",
  "from",
  "to",
  "primaryBranchId",
  "previousPrimaryBranchId",
  "addedBranchIds",
  "removedBranchIds",
  "branchId",
  "ip",
  "userAgent",
  "leadCode",
  "leadId",
]);

/** Before → After rows of a change (empty when the action is not a change of values). */
export function changeRows(action: string, metadata: unknown, labels: ActivityLabels = {}): ChangeRow[] {
  const meta = asMeta(metadata);
  const rows: ChangeRow[] = [];
  const add = (field: string, from: unknown, to: unknown) => rows.push({ field, from: displayValue(from, labels), to: displayValue(to, labels) });

  const changes = asMeta(meta.changes);
  for (const [key, change] of Object.entries(changes)) {
    const pair = asMeta(change);
    add(fieldLabel(key), pair.from, pair.to);
  }

  const before = asMeta(meta.before);
  const after = asMeta(meta.after);
  if (meta.before && meta.after) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) add(fieldLabel(key), before[key], after[key]);
    }
  }

  const toStatus = meta.toStatus ?? STATUS_AFTER[action];
  if ((meta.fromStatus || toStatus) && meta.fromStatus !== toStatus) add("Status", meta.fromStatus, toStatus);
  if ("toUserId" in meta) add("Assigned to", meta.fromUserId, meta.toUserId);
  if ("promisedAt" in meta && meta.previousPromisedAt) add("Visit date", meta.previousPromisedAt, meta.promisedAt);
  if ("from" in meta || "to" in meta) add(FROM_TO_FIELD[action] ?? "Value", meta.from, meta.to);
  if ("previousPrimaryBranchId" in meta && meta.previousPrimaryBranchId !== meta.primaryBranchId) {
    add("Primary branch", meta.previousPrimaryBranchId, meta.primaryBranchId);
  }
  if (Array.isArray(meta.addedBranchIds) && meta.addedBranchIds.length) add("Branch access added", null, meta.addedBranchIds);
  if (Array.isArray(meta.removedBranchIds) && meta.removedBranchIds.length) add("Branch access removed", meta.removedBranchIds, null);
  return rows;
}

/** Remaining metadata as label/value pairs. Internal ids are left out unless they resolve to a name. */
export function otherDetails(metadata: unknown, labels: ActivityLabels = {}): [string, string][] {
  const lines: [string, string][] = [];
  for (const [key, value] of Object.entries(asMeta(metadata))) {
    if (SHOWN_ELSEWHERE.has(key)) continue;
    if (/Ids?$/.test(key)) {
      const ids = (Array.isArray(value) ? value : [value]).filter((id): id is string => typeof id === "string");
      if (ids.length === 0 || !ids.every((id) => labels[id])) continue;
    }
    lines.push([fieldLabel(key), displayValue(value, labels)]);
  }
  return lines;
}
