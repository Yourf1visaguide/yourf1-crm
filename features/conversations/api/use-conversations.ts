"use client";

import { ApiClientError } from "@/lib/api-client-response";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { BACKGROUND_REFRESH_MS } from "@/lib/query-refresh";
import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { REALTIME_EVENTS, type InboxChangedEvent } from "@/lib/realtime/events";
import { useRealtimeEvent } from "@/lib/realtime/realtime-provider";
import { toast } from "@/components/ui/toast";
import { useBranchContext } from "@/providers/branch-provider";
import type { WhatsAppContent } from "@/features/messaging/whatsapp-message-content";

import type { InboxTag, RouteDepartment } from "../routing";
import type { ConversationDetail, ConversationListResponse, ConversationNoteItem, MessagePage } from "../types";

export type ConversationFilter = "all" | "needs_reply" | "routed" | "open" | "closed";

export const conversationKeys = {
  all: ["conversations"] as const,
  list: (branchId: string, search: string, filter: ConversationFilter) => ["conversations", "list", branchId, search, filter] as const,
  detail: (id: string) => ["conversations", "detail", id] as const,
  messages: (id: string) => ["conversations", "messages", id] as const,
  notes: (id: string) => ["conversations", "notes", id] as const,
};

export function useInboxRealtimeSync() {
  const queryClient = useQueryClient();
  useRealtimeEvent<InboxChangedEvent>(REALTIME_EVENTS.inboxChanged, ({ conversationId, scope }) => {
    void queryClient.invalidateQueries({ queryKey: conversationKeys.messages(conversationId) });
    void queryClient.invalidateQueries({ queryKey: conversationKeys.notes(conversationId) });
    if (scope === "conversation") {
      void queryClient.invalidateQueries({ queryKey: conversationKeys.detail(conversationId) });
      void queryClient.invalidateQueries({ queryKey: ["conversations", "list"] });
    }
  });
  useRealtimeEvent("reconnected", () => {
    void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
  });
}

export function useConversationList(search: string, filter: ConversationFilter) {
  const { selectedBranchId, isReady } = useBranchContext();

  return useInfiniteQuery({
    queryKey: conversationKeys.list(selectedBranchId ?? "__unselected__", search, filter),
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ page: String(pageParam), filter });
      if (search) params.set("search", search);
      return (await apiFetch<ConversationListResponse>(`/api/conversations?${params}`, { headers: branchHeaders(selectedBranchId) })).data;
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage, pages) => (lastPage.hasMore ? pages.length + 1 : undefined),
    enabled: isReady && selectedBranchId !== null,
    refetchInterval: BACKGROUND_REFRESH_MS,
    retry: false,
  });
}

export function useConversationDetail(conversationId: string | null) {
  return useQuery({
    queryKey: conversationKeys.detail(conversationId ?? ""),
    queryFn: async () => (await apiFetch<ConversationDetail>(`/api/conversations/${conversationId}`)).data,
    enabled: Boolean(conversationId),
    // Also refresh once as the WhatsApp reply window closes.
    refetchInterval: ({ state }) => {
      const expiresAt = state.data?.windowExpiresAt;
      const remaining = expiresAt ? Date.parse(expiresAt) - Date.now() : 0;
      return remaining > 0 ? Math.min(remaining + 1000, BACKGROUND_REFRESH_MS) : BACKGROUND_REFRESH_MS;
    },
    retry: false,
  });
}

export function useConversationMessages(conversationId: string | null) {
  return useInfiniteQuery({
    queryKey: conversationKeys.messages(conversationId ?? ""),
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams(pageParam ? { before: pageParam } : {});
      return (await apiFetch<MessagePage>(`/api/conversations/${conversationId}/messages?${params}`)).data;
    },
    initialPageParam: null as string | null,
    // Older pages are loaded upwards.
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: Boolean(conversationId),
    refetchInterval: BACKGROUND_REFRESH_MS,
    retry: false,
  });
}

export function useSendMessage(conversationId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { content: WhatsAppContent; idempotencyKey: string; replyToMessageId?: string }) =>
      (await apiFetch<{ messageId: string; duplicate: boolean }>(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        body: JSON.stringify(input),
      })).data,

    onSettled: async () => {
      // A failed send is saved too (with its reason), so always refresh the thread.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationKeys.messages(conversationId) }),
        queryClient.invalidateQueries({ queryKey: ["conversations", "list"] }),
      ]);
    },

    onError: (error) => {
      toast.add({ title: error instanceof ApiClientError && error.code === "DELIVERY_PENDING" ? "Awaiting delivery confirmation" : "Message not sent", description: error.message });
    },
  });
}

export function useUpdateConversationStatus(conversationId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (status: "OPEN" | "CLOSED") =>
      (await apiFetch<{ id: string }>(`/api/conversations/${conversationId}`, { method: "PATCH", body: JSON.stringify({ status }) })).data,

    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: conversationKeys.all });
    },

    onError: (error) => {
      toast.add({ title: "Could not update conversation", description: error.message });
    },
  });
}

// ---------------------------------------------------------------------------
// Internal side (staff only): notes, routing, tags
// ---------------------------------------------------------------------------

export function useConversationNotes(conversationId: string | null) {
  return useQuery({
    queryKey: conversationKeys.notes(conversationId ?? ""),
    queryFn: async () => (await apiFetch<ConversationNoteItem[]>(`/api/conversations/${conversationId}/notes`)).data,
    enabled: Boolean(conversationId),
    refetchInterval: BACKGROUND_REFRESH_MS,
    retry: false,
  });
}

/** After an internal change: the thread, the header, the list, the Action center and badges. */
function useRefreshInternal(conversationId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: conversationKeys.notes(conversationId) }),
      queryClient.invalidateQueries({ queryKey: conversationKeys.detail(conversationId) }),
      queryClient.invalidateQueries({ queryKey: ["conversations", "list"] }),
      queryClient.invalidateQueries({ queryKey: ["action-center"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    ]);
}

export function useAddNote(conversationId: string) {
  const refresh = useRefreshInternal(conversationId);
  return useMutation({
    mutationFn: async (body: string) =>
      (await apiFetch<{ id: string; answeredRoute: boolean }>(`/api/conversations/${conversationId}/notes`, { method: "POST", body: JSON.stringify({ body }) })).data,
    onSuccess: refresh,
    onError: (error) => toast.add({ type: "error", title: "Note not saved", description: error.message }),
  });
}

export function useRouteConversation(conversationId: string) {
  const refresh = useRefreshInternal(conversationId);
  return useMutation({
    mutationFn: async (input: { department: RouteDepartment; question: string }) =>
      (await apiFetch<{ id: string }>(`/api/conversations/${conversationId}/routing`, { method: "POST", body: JSON.stringify(input) })).data,
    onSuccess: async () => {
      await refresh();
      toast.add({ type: "success", title: "Chat routed", description: "The department has been notified." });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not route the chat", description: error.message }),
  });
}

export function useClearRouting(conversationId: string) {
  const refresh = useRefreshInternal(conversationId);
  return useMutation({
    mutationFn: async () => (await apiFetch<{ id: string }>(`/api/conversations/${conversationId}/routing`, { method: "DELETE" })).data,
    onSuccess: refresh,
    onError: (error) => toast.add({ type: "error", title: "Could not clear the routing", description: error.message }),
  });
}

export function useSetTags(conversationId: string) {
  const refresh = useRefreshInternal(conversationId);
  return useMutation({
    mutationFn: async (tags: InboxTag[]) =>
      (await apiFetch<{ tags: InboxTag[] }>(`/api/conversations/${conversationId}/tags`, { method: "PUT", body: JSON.stringify({ tags }) })).data,
    onSuccess: refresh,
    onError: (error) => toast.add({ type: "error", title: "Tags not saved", description: error.message }),
  });
}
