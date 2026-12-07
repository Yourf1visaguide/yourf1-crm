"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { toast } from "@/components/ui/toast";
import { useBranchContext } from "@/providers/branch-provider";
import type { NotificationCategoryKey } from "@/lib/notifications/catalogue";

import type { NotificationAction } from "../schemas";
import type { NotificationItem, NotificationListResponse, NotificationState, NotificationSummary } from "../types";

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

type ListData = InfiniteData<NotificationListResponse, string | null>;

/** Is this item still shown in a list with these filters after the change? */
function stillShown(item: NotificationItem, filters: NotificationListFilters | undefined) {
  if (!filters) return true;
  if (filters.priorityOnly) return !item.readAt && !item.archivedAt;
  switch (filters.state) {
    case "unread":
      return !item.readAt && !item.archivedAt;
    case "read":
      return Boolean(item.readAt) && !item.archivedAt;
    case "archived":
      return Boolean(item.archivedAt);
    default:
      return !item.archivedAt;
  }
}

function applyLocally(item: NotificationItem, action: NotificationAction["action"], now: string): NotificationItem {
  switch (action) {
    case "read":
      return { ...item, readAt: item.readAt ?? now };
    case "unread":
      return { ...item, readAt: null };
    case "archive":
      return { ...item, archivedAt: now };
    case "unarchive":
      return { ...item, archivedAt: null };
    case "clear":
      return { ...item, readAt: item.readAt ?? now, archivedAt: now };
  }
}

/**
 * Read / unread / archive / clear: single, bulk or all. The screen changes at once (optimistic);
 * the server call runs behind it, and on failure the previous lists come back.
 */
export function useNotificationAction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: NotificationAction) =>
      (await apiFetch<{ changed: number }>("/api/notifications", { method: "PATCH", body: JSON.stringify(body) })).data,

    onMutate: async (body) => {
      // Stop refreshes in flight from overwriting the change we are about to show.
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      const lists = queryClient.getQueriesData<ListData>({ queryKey: ["notifications", "list"] });
      const summaries = queryClient.getQueriesData<NotificationSummary>({ queryKey: ["notifications", "summary"] });

      const now = new Date().toISOString();
      const ids = new Set(body.ids ?? []);
      const targets = (item: NotificationItem) =>
        body.all ? (body.action === "unarchive" ? Boolean(item.archivedAt) : !item.archivedAt) : ids.has(item.id);

      // Unread items that this action marks read (for the bell and sidebar badges).
      const nowRead = new Map<string, NotificationItem>();
      for (const [key, data] of lists) {
        if (!data) continue;
        const filters = key[2] as NotificationListFilters | undefined;
        const pages = data.pages.map((page) => ({
          ...page,
          items: page.items.flatMap((item) => {
            if (!targets(item)) return [item];
            const next = applyLocally(item, body.action, now);
            if (!item.readAt && next.readAt) nowRead.set(item.id, item);
            return stillShown(next, filters) ? [next] : [];
          }),
        }));
        queryClient.setQueryData<ListData>(key, { ...data, pages });
      }

      for (const [key, summary] of summaries) {
        if (!summary || !(body.action === "read" || body.action === "clear")) continue;
        const sections = { ...summary.sections };
        if (body.all) {
          // Everything read: only the work counts stay (Inbox replies, open office issues, actions).
          for (const section of Object.keys(sections) as (keyof typeof sections)[]) {
            if (section !== "INBOX" && section !== "OFFICE_REPORTS" && section !== "ACTION_CENTER") delete sections[section];
          }
          queryClient.setQueryData<NotificationSummary>(key, { ...summary, unread: 0, sections });
        } else {
          for (const item of nowRead.values()) {
            if (item.section && sections[item.section]) sections[item.section] = Math.max(0, (sections[item.section] ?? 0) - 1);
          }
          queryClient.setQueryData<NotificationSummary>(key, { ...summary, unread: Math.max(0, summary.unread - nowRead.size), sections });
        }
      }

      return { lists, summaries };
    },

    onError: (error, _body, context) => {
      for (const [key, data] of context?.lists ?? []) queryClient.setQueryData(key, data);
      for (const [key, data] of context?.summaries ?? []) queryClient.setQueryData(key, data);
      toast.add({ title: "Could not update notifications", description: error.message });
    },

    // Fetch the real counts in the background (not awaited, so nothing waits for it).
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}
