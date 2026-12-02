"use client";

import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";

import type { PublicBranchDeletionImpact } from "../types";
import { branchKeys } from "./branch-keys";

/** Live counts of what belongs to a branch (fetched fresh each time the dialog opens). */
export function useBranchImpact(branchId: string) {
  return useQuery({
    queryKey: branchKeys.impact(branchId),
    queryFn: async () =>
      (await apiFetch<PublicBranchDeletionImpact>(`/api/branches/${branchId}/impact`)).data,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}
