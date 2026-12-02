"use client";

import { useQuery } from "@tanstack/react-query";
import { getLeadAssignees } from "./get-lead-assignees";
import { leadKeys } from "./lead-query-keys";

/** Assignees for the branch the lead is being created in (the form's branch). */
export function useLeadAssignees(
  assignmentType: "TELECALLING" | "COUNSELLING",
  branchId: string,
) {
  return useQuery({
    queryKey: leadKeys.assignees(branchId, assignmentType),
    queryFn: () => getLeadAssignees(assignmentType, branchId),
    enabled: Boolean(branchId),
    staleTime: 0,
    refetchOnMount: "always",
  });
}
