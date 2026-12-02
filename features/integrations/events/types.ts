import type { InboundEventSource, InboundEventStatus, IntegrationProvider } from "@/prisma/generated/prisma/enums";

export type InboundEventListItem = {
  id: string;
  source: InboundEventSource;
  eventType: string;
  subjectId: string;
  status: InboundEventStatus;
  provider: IntegrationProvider | null;
  attempts: number;
  lastError: string | null;
  branchName: string | null;
  endpointName: string | null;
  lead: { id: string; leadCode: string } | null;
  receivedAt: string;
  processedAt: string | null;
  canReprocess: boolean;
};

export type InboundEventListResponse = {
  events: InboundEventListItem[];
  counts: Record<InboundEventStatus, number>;
  pagination: { page: number; limit: number; total: number; totalPages: number };
};
