"use client";

import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";

import type { BranchDetail } from "../types";
import { branchKeys } from "./branch-keys";

export function useBranch(branchId: string | null) {
  return useQuery({
    queryKey: branchId ? branchKeys.detail(branchId) : [...branchKeys.all, "detail", "none"],
    queryFn: async () =>
      (await apiFetch<BranchDetail>(`/api/branches/${branchId}`)).data,
    enabled: Boolean(branchId),
    // Always fresh when a sheet opens (another admin may have changed it).
    staleTime: 0,
    retry: false,
  });
}
