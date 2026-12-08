"use client";

import { ApiClientError } from "@/lib/api-client-response";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { toast } from "@/components/ui/toast";
import { useBranchContext } from "@/providers/branch-provider";
import type { WhatsAppContent } from "@/features/messaging/whatsapp-message-content";

import type { ConversationDetail, ConversationListResponse, MessagePage } from "../types";

export type ConversationFilter = "all" | "needs_reply" | "open" | "closed";

export const conversationKeys = {
  all: ["conversations"] as const,
  list: (branchId: string, search: string, filter: ConversationFilter) => ["conversations", "list", branchId, search, filter] as const,
  detail: (id: string) => ["conversations", "detail", id] as const,
  messages: (id: string) => ["conversations", "messages", id] as const,
};

// Polling until live updates exist. React Query pauses it while the tab is hidden.
const LIST_REFRESH_MS = 15_000;
const THREAD_REFRESH_MS = 5_000;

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
    refetchInterval: LIST_REFRESH_MS,
    retry: false,
  });
}

export function useConversationDetail(conversationId: string | null) {
  return useQuery({
    queryKey: conversationKeys.detail(conversationId ?? ""),
    queryFn: async () => (await apiFetch<ConversationDetail>(`/api/conversations/${conversationId}`)).data,
    enabled: Boolean(conversationId),
    // The 24-hour window changes over time.
    refetchInterval: 60_000,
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
    refetchInterval: THREAD_REFRESH_MS,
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
