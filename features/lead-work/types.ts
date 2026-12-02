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
  convertedAt: string | null;
};

export type LeadWorkListResponse = {
  leads: LeadWorkItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  // Count per tab key (same filters as the tab itself).
  counts: Record<string, number>;
  // Admin sees everyone's leads (adds the "Assigned to" column).
  seesAll: boolean;
};
