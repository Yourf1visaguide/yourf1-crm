"use client";

import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";

import type { BranchListResponse } from "../types";
import { branchKeys } from "./branch-keys";

export function useBranchesManage() {
  return useQuery({
    queryKey: branchKeys.manage(),
    queryFn: async () =>
      (await apiFetch<BranchListResponse>("/api/branches/manage")).data,
    staleTime: 30 * 1000,
    retry: false,
  });
}
