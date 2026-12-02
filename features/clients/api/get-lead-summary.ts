import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";

import type { LeadSummary } from "../schemas/lead-summary-schema";

export type GetLeadSummaryParams = {
  from: string;
  to: string;
};

export async function getLeadSummary({
  from,
  to,
}: GetLeadSummaryParams, branchId: string): Promise<LeadSummary> {
  const params = new URLSearchParams({
    from,
    to,
  });

  const response = await apiFetch<LeadSummary>(
    `/api/leads/summary?${params.toString()}`,
    { headers: branchHeaders(branchId) },
  );

  return response.data;
}
