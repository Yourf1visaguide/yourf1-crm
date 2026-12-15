/**
 * Inbox routing and tags (client-safe). Owner's list: chats can be routed to Filing, Teaching or
 * Finance only. The department answers Reception with an internal note; Reception replies to the
 * student. Tags are internal and never shown to the student.
 */
import type { DEPARTMENT, ROLES } from "@/prisma/generated/prisma/enums";

export const ROUTE_DEPARTMENTS = ["FILING", "TEACHING", "FINANCE"] as const satisfies readonly DEPARTMENT[];
export type RouteDepartment = (typeof ROUTE_DEPARTMENTS)[number];

export const ROUTE_DEPARTMENT_LABEL: Record<RouteDepartment, string> = { FILING: "Filing", TEACHING: "Teaching", FINANCE: "Finance" };

/** Which role answers for which department. */
export const DEPARTMENT_ROLE: Record<RouteDepartment, ROLES> = { FILING: "FILING", TEACHING: "TEACHER", FINANCE: "FINANCE" };

/** The departments a person answers for (by role). */
export function departmentsOf(roles: readonly ROLES[]): RouteDepartment[] {
  return ROUTE_DEPARTMENTS.filter((department) => roles.includes(DEPARTMENT_ROLE[department]));
}

export function isRouteDepartment(value: string | null | undefined): value is RouteDepartment {
  return (ROUTE_DEPARTMENTS as readonly string[]).includes(value ?? "");
}

export const INBOX_TAGS = [
  { value: "DOCUMENTS", label: "Documents" },
  { value: "FEES", label: "Fees" },
  { value: "EXAM", label: "Exam" },
  { value: "VISA_STATUS", label: "Visa status" },
  { value: "CLASSES", label: "Classes" },
  { value: "URGENT", label: "Urgent" },
  { value: "COMPLAINT", label: "Complaint" },
] as const;

export type InboxTag = (typeof INBOX_TAGS)[number]["value"];

export const INBOX_TAG_LABEL = Object.fromEntries(INBOX_TAGS.map((tag) => [tag.value, tag.label])) as Record<InboxTag, string>;

export const NOTE_MAX = 2000;
