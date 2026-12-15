import { z } from "zod";

/**
 * Every company setting, with its type, limits and DEFAULT. The database (AppSetting) only stores
 * values an admin changed, so adding a setting here needs no migration and loses no data.
 * Client-safe: the settings page builds itself from this list.
 *
 * Amounts that end up on records (commissions, invoice fee, GST) are copied onto the record when
 * it is created, so changing a setting never rewrites history.
 */

export type SettingGroup = "OFFICE" | "TELECALLING" | "COUNSELLING" | "INBOX" | "DOCUMENTS" | "FINANCE";

export const SETTING_GROUPS: Record<SettingGroup, { label: string; description: string }> = {
  OFFICE: { label: "Office hours", description: "Used when a person has no work schedule, and for weekly offs." },
  TELECALLING: { label: "Telecalling alerts", description: "Call backs and visit confirmations: reminders, snooze and escalation." },
  COUNSELLING: { label: "Counselling alerts", description: "Check-in for leads the counsellor has not moved: continue, mark cold, reject or convert." },
  INBOX: { label: "Inbox reply time (SLA)", description: "How long a student's WhatsApp message may wait for a staff reply before Admin is alerted." },
  DOCUMENTS: { label: "Documents", description: "Alerts for documents still missing (only those marked “Alert when missing” in Settings → Documents)." },
  FINANCE: { label: "Fees & commissions", description: "Used when Finance is built. Changes apply to new records only." },
};

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour), e.g. 09:30");

export const shiftSchema = z
  .object({ start: time, end: time })
  .refine((value) => value.start < value.end, { message: "The shift must end after it starts." });

// 0 = Sunday ... 6 = Saturday (JavaScript getDay()).
const weekdays = z.array(z.number().int().min(0).max(6)).max(6, "At least one working day is needed.");

type Kind = "shift" | "weekdays" | "minutes" | "hours" | "days" | "count" | "money" | "percent";

type Definition<T> = {
  group: SettingGroup;
  label: string;
  description: string;
  kind: Kind;
  schema: z.ZodType<T>;
  default: T;
};

function define<T>(definition: Definition<T>) {
  return definition;
}

export const SETTINGS = {
  "office.defaultShift": define({
    group: "OFFICE",
    label: "Default shift",
    description: "Working hours for anyone without their own schedule.",
    kind: "shift",
    schema: shiftSchema,
    default: { start: "09:30", end: "18:30" },
  }),
  "office.weeklyOff": define({
    group: "OFFICE",
    label: "Weekly off",
    description: "Days the office is closed for everyone.",
    kind: "weekdays",
    schema: weekdays,
    default: [0],
  }),
  "telecalling.escalateAfterMinutes": define({
    group: "TELECALLING",
    label: "Escalate an unhandled call after",
    description: "Working minutes of the telecaller's shift. Reception and Admin are then alerted.",
    kind: "minutes",
    schema: z.number().int().min(15).max(480),
    default: 60,
  }),
  "telecalling.visitConfirmHoursBefore": define({
    group: "TELECALLING",
    label: "Escalate an unconfirmed visit",
    description: "Hours before the visit (or the start of the shift, if that is later).",
    kind: "hours",
    schema: z.number().int().min(1).max(12),
    default: 2,
  }),
  "telecalling.visitMissedAfterMinutes": define({
    group: "TELECALLING",
    label: "Visit counts as missed after",
    description: "Minutes after the visit time with no counsellor assigned. The telecaller is asked to call and reschedule.",
    kind: "minutes",
    schema: z.number().int().min(15).max(480),
    default: 60,
  }),
  "telecalling.snoozeMinutes": define({
    group: "TELECALLING",
    label: "Snooze length",
    description: "How long \"Snooze\" hides a due call.",
    kind: "minutes",
    schema: z.number().int().min(5).max(60),
    default: 10,
  }),
  "telecalling.maxSnoozes": define({
    group: "TELECALLING",
    label: "Snoozes allowed per call",
    description: "After this, the call can only be cleared by logging it.",
    kind: "count",
    schema: z.number().int().min(0).max(5),
    default: 2,
  }),
  "counselling.checkInAfterHours": define({
    group: "COUNSELLING",
    label: "Ask the counsellor to check in after",
    description: "Hours since the counsellor was assigned or last updated the lead (clock hours; weekly off days are skipped). Repeats until the lead is cold, rejected or converted.",
    kind: "hours",
    schema: z.number().int().min(12).max(240),
    default: 48,
  }),
  "inbox.replyWithinHours": define({
    group: "INBOX",
    label: "Staff reply needed within",
    description: "Hours from the student's first unanswered WhatsApp message (clock hours; weekly off days are skipped). A staff reply or closing the chat stops the clock. Applies to new messages.",
    kind: "hours",
    schema: z.number().int().min(1).max(168),
    default: 24,
  }),
  "documents.alertEveryDays": define({
    group: "DOCUMENTS",
    label: "Alert about missing documents every",
    description: "Days. Filing (high priority), Reception and Admin are reminded until the document is received.",
    kind: "days",
    schema: z.number().int().min(1).max(30),
    default: 5,
  }),
  "finance.registrationFee": define({
    group: "FINANCE",
    label: "Registration fee",
    description: "Standard registration invoice amount (₹).",
    kind: "money",
    schema: z.number().min(0).max(10_000_000),
    default: 36000,
  }),
  "finance.gstPercent": define({
    group: "FINANCE",
    label: "GST on online / bank payments",
    description: "Percent. Applied only when the client pays online or by bank transfer.",
    kind: "percent",
    schema: z.number().min(0).max(100),
    default: 18,
  }),
  "commission.telecaller": define({
    group: "FINANCE",
    label: "Telecaller commission",
    description: "₹ credited to the assigned telecaller when the registration payment is logged.",
    kind: "money",
    schema: z.number().min(0).max(1_000_000),
    default: 1000,
  }),
  "commission.counsellor": define({
    group: "FINANCE",
    label: "Counsellor commission",
    description: "₹ credited to the counsellor when the registration payment is logged.",
    kind: "money",
    schema: z.number().min(0).max(1_000_000),
    default: 4000,
  }),
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = (typeof SETTINGS)[K]["default"];

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

export function isSettingKey(value: unknown): value is SettingKey {
  return typeof value === "string" && Object.hasOwn(SETTINGS, value);
}

/** Finance values are sensitive (Activity marks their changes). */
export function isSensitiveSetting(key: SettingKey) {
  return SETTINGS[key].group === "FINANCE";
}

export const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
