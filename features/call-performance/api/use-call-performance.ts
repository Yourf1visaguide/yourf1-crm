"use client";

import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { useBranchContext } from "@/providers/branch-provider";

import type { PerformanceDetail, TeamRow } from "../types";

type Range = { from: string; to: string };

const keys = {
  all: ["call-performance"] as const,
  team: (branchId: string, range: Range) => ["call-performance", "team", branchId, range] as const,
  detail: (userId: string, branchId: string, range: Range) => ["call-performance", "detail", userId, branchId, range] as const,
};

const query = (range: Range) => new URLSearchParams({ from: range.from, to: range.to }).toString();

/** Admin: every telecaller of the selected branch(es) for the selected dates. */
export function useTeamPerformance(range: Range) {
  const { selectedBranchId, isReady } = useBranchContext();
  return useQuery({
    queryKey: keys.team(selectedBranchId ?? "__unselected__", range),
    queryFn: async () => (await apiFetch<TeamRow[]>(`/api/call-performance?${query(range)}`, { headers: branchHeaders(selectedBranchId as string) })).data,
    enabled: isReady && selectedBranchId !== null,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

/** One telecaller ("me" = yourself) for the selected branch and dates. */
export function usePerformanceDetail(userId: string, range: Range) {
  const { selectedBranchId, isReady } = useBranchContext();
  return useQuery({
    queryKey: keys.detail(userId, selectedBranchId ?? "__unselected__", range),
    queryFn: async () =>
      (await apiFetch<PerformanceDetail>(`/api/call-performance/${encodeURIComponent(userId)}?${query(range)}`, { headers: branchHeaders(selectedBranchId as string) })).data,
    enabled: isReady && selectedBranchId !== null,
    placeholderData: (previous) => previous,
    retry: false,
  });
}
