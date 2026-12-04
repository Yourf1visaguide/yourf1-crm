import type { OfficeReport, OfficeReportSessionKey } from "./schemas/office-reports-schema";

/** An office problem that is still open (carries into every next report until fixed). */
export type OfficeIssueItem = {
  id: string;
  itemKey: string;
  category: string;
  label: string;
  note: string;
  actionTaken: string | null;
  followUpRequired: boolean;
  branchName: string | null;
  // Where it was first reported, and the latest report that still had it.
  openedOn: { reportDate: string; session: OfficeReportSessionKey };
  lastSeenOn: { reportDate: string; session: OfficeReportSessionKey };
  createdAt: string;
};

/** A fixed issue: how, by whom, when. */
export type FixedOfficeIssueItem = OfficeIssueItem & {
  resolvedNote: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
};

/** Today's reports of the signed-in person's own office, and what they can do now. */
export type OfficeToday = {
  date: string; // YYYY-MM-DD (office day)
  branchName: string | null;
  morning: OfficeReport | null;
  evening: OfficeReport | null;
  // Next report to submit today (null = both done).
  due: OfficeReportSessionKey | null;
  // Open issues of this office (used to pre-fill a new report).
  openIssues: OfficeIssueItem[];
};
