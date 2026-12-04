import type { ApplicationStatus, ApplicationType, LeadSource, LeadStatus, LeadVisitStatus } from "@/prisma/generated/prisma/enums";

export type PersonRef = { id: string; name: string };

export type LeadWorkItem = {
  id: string;
  leadCode: string;
  clientId: string;
  clientName: string;
  phone: string | null;
  status: LeadStatus;
  source: LeadSource;
  createdAt: string;
  applicationType: ApplicationType | null;
  applicationStatus: ApplicationStatus | null;
  telecaller: PersonRef | null;
  counsellor: PersonRef | null;
  lastCall: { outcome: string; at: string } | null;
  openVisit: { id: string; promisedAt: string; status: LeadVisitStatus } | null;
  // Open call back the telecaller promised (shown under "Last call").
  callbackAt: string | null;
  convertedAt: string | null;
};

/** A call the signed-in telecaller has to make (due-call bar and "Due now" list). */
export type MyCallTask = {
  id: string;
  type: "LEAD_CALLBACK" | "VISIT_CONFIRMATION";
  title: string;
  dueAt: string;
  snoozedUntil: string | null;
  snoozeCount: number;
  // Snooze rules of the lead's branch.
  maxSnoozes: number;
  snoozeMinutes: number;
  missedVisit: boolean;
  note: string | null;
  lead: { id: string; clientId: string; leadCode: string; clientName: string; phone: string | null };
  visit: { id: string; promisedAt: string; status: LeadVisitStatus } | null;
};

export type MyCallTasksResponse = {
  tasks: MyCallTask[];
  // Office hours of the telecaller's own branch (to warn when a call back is planned outside them).
  office: { defaultShift: { start: string; end: string }; weeklyOff: number[] };
};

export type LeadWorkListResponse = {
  leads: LeadWorkItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  // Count per tab key (same filters as the tab itself).
  counts: Record<string, number>;
  // Admin sees everyone's leads (adds the "Assigned to" column).
  seesAll: boolean;
};
