import type { ROLES } from "@/prisma/generated/prisma/enums";

/**
 * Every notification the CRM can send, with its DEFAULT recipients. An admin can override any of
 * these in Settings → Notifications (stored in NotificationRule); without an override these
 * defaults apply. Adding an event = one entry here + one notify() call where it happens.
 *
 * Client-safe (no secrets, no server imports): the settings page and the UI read it too.
 */

export type NotificationCategoryKey = "LEADS" | "APPLICATIONS" | "FINANCE" | "TASKS" | "SYSTEM";
export type NotificationPriorityKey = "LOW" | "NORMAL" | "HIGH" | "URGENT";
// Sidebar badge keys (must match nav-config `badge` values). INBOX (conversations waiting for a
// reply) and OFFICE_REPORTS (open office issues) are counts of work, not of notifications.
// ACTION_CENTER = open required actions (also a work count).
export type NotificationSection = "CLIENTS" | "TELECALLING" | "COUNSELLING" | "FILING" | "INBOX" | "OFFICE_REPORTS" | "ACTION_CENTER";

export type NotificationEventDefinition = {
  label: string;
  description: string;
  category: NotificationCategoryKey;
  section: NotificationSection | null;
  priority: NotificationPriorityKey;
  // Defaults (overridable per event by an admin).
  recipientRoles: readonly ROLES[];
  includeAssignee: boolean;
  includeAdmins: boolean;
  // false = reserved for a module that is not built yet (shown as "coming soon" in settings).
  available: boolean;
};

export const NOTIFICATION_EVENTS = {
  TEACHING_ASSIGNED: {
    label: "Student assigned to Teaching",
    description: "A study-visa student has been assigned to a teacher for the 10-day language sprint.",
    category: "APPLICATIONS", section: null, priority: "NORMAL",
    recipientRoles: [], includeAssignee: true, includeAdmins: true, available: true,
  },
  // Owner's rule: notify the Counselor, Reception and the Filing team: the student's own counsellor +
  // the Reception and Filing staff whose primary branch is the student's branch (chosen in code).
  TEACHING_EXAM_BOOKED: {
    label: "Language exam booked",
    description: "The teacher logged (or changed) the student's IELTS or PTE exam date. Goes to the student's counsellor and the Reception and Filing team of the student's branch.",
    category: "APPLICATIONS", section: null, priority: "NORMAL",
    recipientRoles: [], includeAssignee: true, includeAdmins: false, available: true,
  },
  // Every active receptionist whose PRIMARY branch is the student's branch is alerted; the task is a
  // shared Reception list for that branch (Action Center → Teaching).
  TEACHING_RECEPTION_ACTION: {
    label: "Teaching action for Reception",
    description: "Call the parents (2 absences in a row or a discipline flag) or collect the exam fee. Every receptionist whose primary branch is the student's branch is alerted.",
    category: "TASKS", section: null, priority: "HIGH",
    recipientRoles: [], includeAssignee: true, includeAdmins: false, available: true,
  },
  // Teacher changed, start date / course changed, sprint stopped or resumed. Recipients chosen in code:
  // the old and new teacher, and on a stop the student's counsellor; Admin by default.
  TEACHING_SPRINT_CHANGED: {
    label: "Teaching sprint changed",
    description: "The student's teacher, start date or course was changed, or the sprint was stopped or resumed.",
    category: "APPLICATIONS", section: null, priority: "NORMAL",
    recipientRoles: [], includeAssignee: true, includeAdmins: true, available: true,
  },
  TEACHING_URGENT_PREP: {
    label: "Urgent prep (from Filing)",
    description: "Filing says the language score is the only thing blocking the file submission.",
    category: "TASKS", section: null, priority: "URGENT",
    recipientRoles: [], includeAssignee: true, includeAdmins: true, available: true,
  },
  LEAD_NEW: {
    label: "New lead",
    description: "A new lead arrived (manual entry, WhatsApp, Facebook/Instagram or IVR).",
    category: "LEADS",
    section: "CLIENTS",
    priority: "NORMAL",
    recipientRoles: ["RECEPTION"],
    includeAssignee: false,
    includeAdmins: true,
    available: true,
  },
  LEAD_ASSIGNED_TELECALLING: {
    label: "Lead assigned for calling",
    description: "A lead was assigned or reassigned to a telecaller.",
    category: "LEADS",
    section: "TELECALLING",
    priority: "NORMAL",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: true,
    available: true,
  },
  LEAD_ASSIGNED_COUNSELLING: {
    label: "Lead assigned for counselling",
    description: "A lead was assigned or reassigned to a counsellor.",
    category: "LEADS",
    section: "COUNSELLING",
    priority: "NORMAL",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: true,
    available: true,
  },
  LEAD_CONVERTED: {
    label: "Lead converted (ready for filing)",
    description: "A counsellor converted a lead; it now appears in Filing for that branch.",
    category: "APPLICATIONS",
    section: "FILING",
    priority: "NORMAL",
    recipientRoles: ["FILING"],
    includeAssignee: false,
    includeAdmins: true,
    available: true,
  },
  LEAD_HANDED_TO_COUNSELLOR: {
    label: "Your lead went to a counsellor",
    description: "A counsellor was assigned to a lead you are calling (e.g. the student walked in).",
    category: "LEADS",
    section: null,
    priority: "NORMAL",
    recipientRoles: [],
    includeAssignee: true, // the lead's telecaller
    includeAdmins: false,
    available: true,
  },
  APPLICATION_STATUS_CHANGED: {
    label: "Application status changed",
    description: "Filing moved an application forward (submitted, visa stamped, denied...).",
    category: "APPLICATIONS",
    // Bell only: the counsellor is informed, but it is not Counselling work (no sidebar badge).
    section: null,
    priority: "NORMAL",
    recipientRoles: [],
    includeAssignee: true, // the lead's counsellor
    includeAdmins: true,
    available: true,
  },
  // Documents (owner's rule): Filing is chased first (high priority, Filing badge); Reception and
  // Admin get a normal reminder. Sent every N days (Settings → General → Documents), office hours only.
  DOCUMENTS_MISSING_FILING: {
    label: "Documents missing (Filing)",
    description: "Documents marked “Alert when missing” are still not received for an application.",
    category: "APPLICATIONS",
    section: "FILING",
    priority: "HIGH",
    recipientRoles: ["FILING"],
    includeAssignee: false,
    includeAdmins: false,
    available: true,
  },
  DOCUMENTS_MISSING: {
    label: "Documents missing (Reception, Admin)",
    description: "Same reminder for Reception of the branch and Admin, so someone collects them from the student.",
    category: "APPLICATIONS",
    section: null,
    priority: "NORMAL",
    recipientRoles: ["RECEPTION"],
    includeAssignee: false,
    includeAdmins: true,
    available: true,
  },
  DOCUMENT_UPLOADED: {
    label: "Document uploaded (to check)",
    description: "A document was uploaded to an application and is waiting for Filing to verify it.",
    category: "APPLICATIONS",
    section: "FILING",
    priority: "NORMAL",
    recipientRoles: ["FILING"],
    includeAssignee: false,
    includeAdmins: false,
    available: true,
  },
  DOCUMENT_REJECTED: {
    label: "Document rejected",
    description: "Filing rejected an uploaded document (blurry, expired...). A new file is needed from the student.",
    category: "APPLICATIONS",
    section: null,
    priority: "HIGH",
    recipientRoles: ["RECEPTION"],
    includeAssignee: false,
    includeAdmins: false,
    available: true,
  },
  VISIT_REMINDER: {
    label: "Confirm visit",
    description: "A scheduled visit needs a confirmation call (the day before, or on the day).",
    category: "TASKS",
    section: "TELECALLING",
    priority: "HIGH",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: false,
    available: true,
  },
  CALL_DUE: {
    label: "Call back due",
    description: "A call back the telecaller promised is due, or a missed visit needs a call to reschedule.",
    category: "TASKS",
    section: "TELECALLING",
    priority: "HIGH",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: false,
    available: true,
  },
  CALL_ESCALATED: {
    label: "Call not handled (escalation)",
    description: "A call back or visit confirmation was not handled in time, or the telecaller is absent.",
    category: "TASKS",
    section: null,
    priority: "URGENT",
    recipientRoles: ["RECEPTION"],
    includeAssignee: false,
    includeAdmins: true,
    available: true,
  },
  CONVERSATION_NEW_MESSAGE: {
    label: "New WhatsApp reply",
    description: "A customer replied on WhatsApp to a lead assigned to you (one per conversation).",
    category: "LEADS",
    section: "INBOX",
    priority: "NORMAL",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: false,
    available: true,
  },
  // Inbox (15 Dec). Recipients of the first two are chosen in code: the department's staff of the
  // chat's branch, and the person who routed it.
  INBOX_ROUTED: {
    label: "Chat routed to your department",
    description: "Reception routed a student's WhatsApp chat to Filing, Teaching or Finance with a question. Answer with an internal note.",
    category: "TASKS", section: null, priority: "HIGH",
    recipientRoles: [], includeAssignee: true, includeAdmins: false, available: true,
  },
  INBOX_ROUTE_ANSWERED: {
    label: "Department answered a routed chat",
    description: "Filing, Teaching or Finance answered your question with an internal note. Reply to the student.",
    category: "TASKS", section: null, priority: "NORMAL",
    recipientRoles: [], includeAssignee: true, includeAdmins: false, available: true,
  },
  INBOX_SLA_BREACHED: {
    label: "Student waiting too long for a reply",
    description: "A student's WhatsApp message has had no staff reply within the time set in Settings → General (24 h by default, Sundays not counted).",
    category: "TASKS", section: null, priority: "URGENT",
    recipientRoles: [], includeAssignee: false, includeAdmins: true, available: true,
  },
  INTEGRATION_FAILING: {
    label: "Integration needs attention",
    description: "WhatsApp, IVR or Lead Ads stopped working (expired token, provider down).",
    category: "SYSTEM",
    section: null,
    priority: "URGENT",
    recipientRoles: [],
    includeAssignee: false,
    includeAdmins: true,
    available: true,
  },
  // Not sent any more (owner's choice): open office issues show as a number on "Reports" in the
  // sidebar instead. Kept so older notifications of this type still display.
  OFFICE_REPORT_SUBMITTED: {
    label: "Office report submitted",
    description: "Not sent: office problems show as a number on Reports in the sidebar.",
    category: "TASKS",
    section: null,
    priority: "LOW",
    recipientRoles: [],
    includeAssignee: false,
    includeAdmins: true,
    available: false,
  },

  // Reserved for modules that are not built yet (emitted once they exist).
  APPLICATION_DEADLINE: {
    label: "Application deadline",
    description: "An application deadline is approaching or overdue.",
    category: "APPLICATIONS",
    section: "FILING",
    priority: "URGENT",
    recipientRoles: ["FILING"],
    includeAssignee: true,
    includeAdmins: true,
    available: false,
  },
  // Client profile: someone wrote "@your.username" in a note.
  NOTE_MENTION: {
    label: "Mentioned in a note",
    description: "Someone mentioned you (@username) in a note on a client profile.",
    category: "TASKS",
    section: null,
    priority: "NORMAL",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: false,
    available: true,
  },
  // Follow-ups from profile notes (stored as tasks).
  TASK_ASSIGNED: {
    label: "Follow-up assigned",
    description: "A follow-up (task) was assigned to you from a client profile.",
    category: "TASKS",
    section: null,
    priority: "NORMAL",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: false,
    available: true,
  },
  TASK_DUE: {
    label: "Follow-up due / overdue",
    description: "A follow-up of yours is due within the hour or overdue.",
    category: "TASKS",
    section: null,
    priority: "HIGH",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: false,
    available: true,
  },
  FOLLOW_UP_COMPLETED: {
    label: "Follow-up done",
    description: "A follow-up you asked for was marked done.",
    category: "TASKS",
    section: null,
    priority: "LOW",
    recipientRoles: [],
    includeAssignee: true, // the person who wrote the note
    includeAdmins: false,
    available: true,
  },
  APPROVAL_NEEDED: {
    label: "Approval needed",
    description: "An expense, refund or other request is waiting for your approval.",
    category: "FINANCE",
    section: null,
    priority: "HIGH",
    recipientRoles: ["HR", "RECEPTION", "TEACHER", "FILING"],
    includeAssignee: false,
    includeAdmins: true,
    available: false,
  },
  PAYMENT_RECEIVED: {
    label: "Payment received",
    description: "A client payment was recorded.",
    category: "FINANCE",
    section: null,
    priority: "LOW",
    recipientRoles: ["FINANCE"],
    includeAssignee: false,
    includeAdmins: true,
    available: false,
  },
  PAYMENT_OVERDUE: {
    label: "Payment overdue",
    description: "A client payment is overdue.",
    category: "FINANCE",
    section: null,
    priority: "URGENT",
    recipientRoles: ["FINANCE"],
    includeAssignee: false,
    includeAdmins: true,
    available: false,
  },
  COUNSELLOR_SLA_BREACHED: {
    label: "Counsellor timeline crossed",
    description: "A counsellor has not acted on a lead within the agreed time.",
    category: "LEADS",
    section: "COUNSELLING",
    priority: "URGENT",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: true,
    available: false,
  },
} as const satisfies Record<string, NotificationEventDefinition>;

export type NotificationEventType = keyof typeof NOTIFICATION_EVENTS;

export function isNotificationEventType(value: unknown): value is NotificationEventType {
  return typeof value === "string" && Object.hasOwn(NOTIFICATION_EVENTS, value);
}

export const NOTIFICATION_CATEGORY_LABEL: Record<NotificationCategoryKey, string> = {
  LEADS: "Leads",
  APPLICATIONS: "Applications",
  FINANCE: "Finance",
  TASKS: "Tasks",
  SYSTEM: "System",
};
