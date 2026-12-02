"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { toast } from "@/components/ui/toast";
import { useBranchContext } from "@/providers/branch-provider";
import type { NotificationCategoryKey } from "@/lib/notifications/catalogue";

import type { NotificationAction } from "../schemas";
import type { NotificationListResponse, NotificationState, NotificationSummary } from "../types";

export const notificationKeys = {
  all: ["notifications"] as const,
  summary: (branchId: string) => ["notifications", "summary", branchId] as const,
  list: (filters: NotificationListFilters) => ["notifications", "list", filters] as const,
};

export type NotificationListFilters = {
  state: NotificationState;
  category: NotificationCategoryKey | null;
  search: string;
  priorityOnly?: boolean;
  limit?: number;
};

// Until live push exists: check every 30 s and when the window regains focus.
const SUMMARY_REFRESH_MS = 30_000;

/** Bell count + sidebar badges. */
export function useNotificationSummary() {
  const { selectedBranchId } = useBranchContext();
  const branchKey = selectedBranchId ?? "all";

  return useQuery({
    queryKey: notificationKeys.summary(branchKey),
    queryFn: async () =>
      (await apiFetch<NotificationSummary>("/api/notifications/summary", { headers: branchHeaders(selectedBranchId) })).data,
    refetchInterval: SUMMARY_REFRESH_MS,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function useNotificationList(filters: NotificationListFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: notificationKeys.list(filters),
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ state: filters.state, limit: String(filters.limit ?? 20) });
      if (filters.category) params.set("category", filters.category);
      if (filters.search) params.set("search", filters.search);
      if (filters.priorityOnly) params.set("priorityOnly", "true");
      if (pageParam) params.set("cursor", pageParam);
      return (await apiFetch<NotificationListResponse>(`/api/notifications?${params}`)).data;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled,
    refetchInterval: SUMMARY_REFRESH_MS,
    retry: false,
  });
}

/** Read / unread / archive / clear / delete — single, bulk or all. Refreshes bell, badges and lists. */
export function useNotificationAction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: NotificationAction) =>
      (await apiFetch<{ changed: number }>("/api/notifications", { method: "PATCH", body: JSON.stringify(body) })).data,

    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),

    onError: (error) => {
      toast.add({ title: "Could not update notifications", description: error.message });
    },
  });
}
