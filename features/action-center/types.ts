/**
 * Action center: one place for the things a person MUST do. Items stay until the work is done
 * (notifications are only news). Client-safe types.
 */

export type ActionTab = "calls" | "documents" | "followUps" | "issues";

export const ACTION_TAB_LABEL: Record<ActionTab, string> = {
  calls: "Calls",
  documents: "Documents",
  followUps: "Follow-ups",
  issues: "Office issues",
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

export type ActionCenterData = {
  // Only the tabs this person has work types for, with their counts.
  tabs: { key: ActionTab; count: number }[];
  seesTeam: boolean; // Admin (and Reception / Filing for their team items): show who it is assigned to
  calls: CallAction[];
  documents: DocumentAction[];
  followUps: FollowUpAction[];
  issues: IssueAction[];
};
