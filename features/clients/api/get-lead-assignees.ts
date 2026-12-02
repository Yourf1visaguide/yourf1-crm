import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import type { LeadAssigneeOption } from "../types";

export async function getLeadAssignees(
  assignmentType: "TELECALLING" | "COUNSELLING",
  branchId: string,
): Promise<LeadAssigneeOption[]> {
  const response = await apiFetch<LeadAssigneeOption[]>(
    `/api/leads/assignees?type=${assignmentType}`,
    { headers: branchHeaders(branchId) },
  );
  return response.data;
}
