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
// Sidebar badge keys (must match nav-config `badge` values).
export type NotificationSection = "CLIENTS" | "TELECALLING" | "COUNSELLING" | "FILING" | "INBOX";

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
  APPLICATION_STATUS_CHANGED: {
    label: "Application status changed",
    description: "Filing moved an application forward (submitted, visa stamped, denied...).",
    category: "APPLICATIONS",
    section: "COUNSELLING",
    priority: "NORMAL",
    recipientRoles: [],
    includeAssignee: true, // the lead's counsellor
    includeAdmins: true,
    available: true,
  },
  VISIT_REMINDER: {
    label: "Visit reminder",
    description: "A scheduled visit is tomorrow or today: call to confirm.",
    category: "TASKS",
    section: "TELECALLING",
    priority: "HIGH",
    recipientRoles: [],
    includeAssignee: true,
    includeAdmins: false,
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
  OFFICE_REPORT_SUBMITTED: {
    label: "Office report submitted",
    description: "A branch submitted its daily office report.",
    category: "TASKS",
    section: null,
    priority: "LOW",
    recipientRoles: [],
    includeAssignee: false,
    includeAdmins: true,
    available: true,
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
