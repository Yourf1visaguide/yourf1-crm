"use client";

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { branchQueryScope } from "@/lib/branch/query-keys";
import { useBranchContext } from "@/providers/branch-provider";

import type { ActivityGroup } from "../describe";
import type { ActivityResponse, ActivitySummary } from "../schemas";

export type ActivityFilters = {
  from: string;
  to: string;
  actorId: string | null;
  group: ActivityGroup | null;
  severity: "sensitive" | "failed" | null;
};

export const activityKeys = {
  all: ["activity"] as const,
  // Branch is part of every key: changing the header branch loads that branch's activity.
  list: (branch: string, filters: ActivityFilters) => [...activityKeys.all, "list", branch, filters] as const,
  summary: (branch: string, filters: Omit<ActivityFilters, "severity">) => [...activityKeys.all, "summary", branch, filters] as const,
  actors: () => [...activityKeys.all, "actors"] as const,
};

function filterParams(filters: Partial<ActivityFilters> & { from: string; to: string }) {
  const params = new URLSearchParams({ from: filters.from, to: filters.to });
  if (filters.actorId) params.set("actorId", filters.actorId);
  if (filters.group) params.set("group", filters.group);
  if (filters.severity) params.set("severity", filters.severity);
  return params;
}

export function useActivity(filters: ActivityFilters) {
  const { selectedBranchId, isReady } = useBranchContext();
  return useInfiniteQuery({
    queryKey: activityKeys.list(branchQueryScope(selectedBranchId), filters),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const params = filterParams(filters);
      if (pageParam) params.set("cursor", pageParam);
      return (await apiFetch<ActivityResponse>(`/api/activity?${params.toString()}`, { headers: branchHeaders(selectedBranchId) })).data;
    },
    getNextPageParam: (last) => last.nextCursor,
    enabled: isReady && selectedBranchId !== null,
  });
}

export function useActivitySummary(filters: Omit<ActivityFilters, "severity">) {
  const { selectedBranchId, isReady } = useBranchContext();
  return useQuery({
    queryKey: activityKeys.summary(branchQueryScope(selectedBranchId), filters),
    queryFn: async () => {
      const params = filterParams(filters);
      params.set("summary", "1");
      return (await apiFetch<ActivitySummary>(`/api/activity?${params.toString()}`, { headers: branchHeaders(selectedBranchId) })).data;
    },
    enabled: isReady && selectedBranchId !== null,
    placeholderData: keepPreviousData,
  });
}

export function useActivityActors() {
  return useQuery({
    queryKey: activityKeys.actors(),
    queryFn: async () => (await apiFetch<{ id: string; name: string; email: string; username: string | null }[]>("/api/activity?actors=1")).data,
    staleTime: 5 * 60_000,
  });
}
