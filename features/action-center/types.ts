/**
 * Action center: one place for the things a person MUST do. Items stay until the work is done
 * (notifications are only news). Client-safe types.
 */

export type ActionTab = "calls" | "documents" | "followUps" | "issues" | "teaching";

export const ACTION_TAB_LABEL: Record<ActionTab, string> = {
  calls: "Calls",
  documents: "Documents",
  followUps: "Follow-ups",
  issues: "Office issues",
  teaching: "Teaching",
};

export type CallAction = {
  id: string;
  kind: "callback" | "visit_confirmation" | "missed_visit";
  title: string;
  dueAt: string;
  escalated: boolean;
  clientName: string;
  leadCode: string;
  assignee: string | null; // shown in team views (Admin / Reception)
  link: string;
};

export type DocumentAction = {
  applicationId: string;
  clientName: string;
  leadCode: string;
  branchName: string | null;
  toCheck: string[]; // uploaded, waiting for Filing
  missing: string[]; // "Alert when missing" items still not received
  nextReminderAt: string | null;
  link: string;
};

export type FollowUpAction = {
  taskId: string;
  noteId: string;
  clientId: string;
  clientName: string;
  text: string;
  dueAt: string | null;
  assignee: string | null;
  canComplete: boolean;
  link: string;
};

export type IssueAction = {
  id: string;
  label: string;
  category: string;
  note: string;
  followUpRequired: boolean;
  branchName: string;
  openedAt: string;
  link: string;
};

export type TeachingAction = {
  id: string;
  title: string;
  // Tasks: parent_contact / exam_fee (Reception), urgent_prep (teacher). Worked out live for the
  // teacher (no "Mark done"; they clear when the work is done): attendance_due, exam_due.
  kind: "parent_contact" | "exam_fee" | "urgent_prep" | "attendance_due" | "exam_due";
  note: string | null; // Filing's reason on an urgent prep
  parentContact: boolean;
  student: string;
  link: string | null;
  assignee: string | null; // shown to Admin when it is someone else's
  canComplete: boolean;
  contacts: { id: string; label: string; href: string }[];
};

export type ActionCenterData = {
  // Only the tabs this person has work types for, with their counts.
  tabs: { key: ActionTab; count: number }[];
  seesTeam: boolean; // Admin (and Reception / Filing for their team items): show who it is assigned to
  calls: CallAction[];
  documents: DocumentAction[];
  followUps: FollowUpAction[];
  issues: IssueAction[];
  teaching: TeachingAction[];
};
