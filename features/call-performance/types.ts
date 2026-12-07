/**
 * Call performance: how each telecaller handles their leads and their due call alerts, for the
 * selected branch and dates. Client-safe types shared by the API and the screens.
 */

export type PerformanceTotals = {
  // Leads
  leadsAssigned: number; // new telecalling assignments in the dates
  leadsStillWithThem: number; // of those, still in telecalling (not yet with a counsellor / closed)
  leadsNotCalled: number; // of those, never called by this person
  avgFirstCallMinutes: number | null; // assignment → first call ("speed to lead")
  // Calls
  callsMade: number;
  callsReached: number; // the client answered (not "not picked" / "wrong number")
  callsNotPicked: number;
  reusedProofs: number; // the same screenshot file used again
  // Due call alerts (call backs, visit confirmations, missed visits)
  alertsDue: number; // due in the dates (cancelled ones not counted)
  alertsOnTime: number; // done before they were escalated
  alertsEscalated: number; // sent to Reception / Admin because not done in time
  snoozes: number;
  // Results
  visitsBooked: number;
  sentToCounsellor: number;
};

export type TeamRow = {
  userId: string;
  name: string;
  username: string | null;
  branchName: string | null;
  isActive: boolean;
  totals: PerformanceTotals;
};

export type ProofRef = { callId: string; reused: boolean } | null;

export type LeadRef = { id: string; clientId: string; leadCode: string; name: string };

export type AlertState = "OPEN" | "ON_TIME" | "LATE" | "MISSED" | "CANCELLED";

export type AlertRow = {
  id: string;
  kind: "CALL_BACK" | "CONFIRM_VISIT" | "MISSED_VISIT";
  dueAt: string;
  closedAt: string | null;
  state: AlertState;
  // Minutes after the due time it was done (or, while open, how late it is now).
  lateMinutes: number | null;
  snoozeCount: number;
  escalatedAt: string | null;
  lead: LeadRef;
  proof: ProofRef;
};

export type CallRow = {
  id: string;
  at: string;
  outcome: string;
  note: string | null;
  fromAlert: boolean;
  lead: LeadRef;
  proof: ProofRef;
};

export type PerformanceDetail = {
  person: { id: string; name: string; username: string | null; branchName: string | null; isActive: boolean };
  totals: PerformanceTotals;
  alerts: AlertRow[];
  calls: CallRow[];
  // Lists are capped; true = there are more rows than shown (narrow the dates).
  truncated: boolean;
};
