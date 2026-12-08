"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";
import { useRealtimeEvent, useRealtimeStatus } from "@/lib/realtime/realtime-provider";
import { REALTIME_EVENTS } from "@/lib/realtime/events";

import { CHAT_FALLBACK_REFRESH_MS, type ChatList, type ChatMessage, type ChatThread } from "../schemas";

export const chatKeys = {
  all: ["chat"] as const,
  list: ["chat", "list"] as const,
  unread: ["chat", "unread"] as const,
  thread: (partnerId: string) => ["chat", "thread", partnerId] as const,
};

/** Connected: real-time events trigger refreshes. Not connected: refresh every 3 minutes. */
function useFallbackInterval() {
  return useRealtimeStatus() === "connected" ? false : CHAT_FALLBACK_REFRESH_MS;
}

export function useChatList() {
  return useQuery({
    queryKey: chatKeys.list,
    queryFn: async () => (await apiFetch<ChatList>("/api/chat")).data,
    refetchInterval: useFallbackInterval(),
    refetchOnWindowFocus: true,
  });
}

/** Sidebar number (+ my id). */
export function useChatUnread(enabled = true) {
  return useQuery({
    queryKey: chatKeys.unread,
    queryFn: async () => (await apiFetch<{ unread: number; me: string }>("/api/chat/unread")).data,
    refetchInterval: useFallbackInterval(),
    refetchOnWindowFocus: true,
    enabled,
    retry: false,
  });
}

/** Messages with one person. Page 0 = newest; next pages = older. */
export function useChatThread(partnerId: string) {
  return useInfiniteQuery({
    queryKey: chatKeys.thread(partnerId),
    queryFn: async ({ pageParam }) =>
      (await apiFetch<ChatThread>(`/api/chat/with/${partnerId}${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ""}`)).data,
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.olderCursor,
    refetchInterval: useFallbackInterval(),
    refetchOnWindowFocus: true,
    retry: false,
  });
}

/** Keeps every chat screen + the sidebar badge in step with real-time events. Mounted once. */
export function useChatRealtimeSync(onIncoming?: (event: { fromUserId: string; conversationId: string }) => void) {
  const queryClient = useQueryClient();
  const refreshAll = () => queryClient.invalidateQueries({ queryKey: chatKeys.all });

  useRealtimeEvent<{ fromUserId: string; conversationId: string }>(REALTIME_EVENTS.chatMessage, (event) => {
    void refreshAll();
    onIncoming?.(event);
  });
  useRealtimeEvent(REALTIME_EVENTS.chatUpdated, () => void refreshAll());
  useRealtimeEvent(REALTIME_EVENTS.chatRead, () => void refreshAll());
  // Back online: fetch anything missed while disconnected.
  useRealtimeEvent(REALTIME_EVENTS.chatAccess, () => void refreshAll());
  useRealtimeEvent("reconnected", () => void refreshAll());
}

export function useSendMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; toUserId: string; body: string; fileId?: string }) =>
      (await apiFetch<ChatMessage>("/api/chat/messages", { method: "POST", body: JSON.stringify(input) })).data,
    onSuccess: async (_message, input) => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: chatKeys.thread(input.toUserId) }), queryClient.invalidateQueries({ queryKey: chatKeys.list })]);
    },
  });
}

export function useEditMessage(partnerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; body: string }) =>
      (await apiFetch<ChatMessage>(`/api/chat/messages/${input.id}`, { method: "PATCH", body: JSON.stringify({ body: input.body }) })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: chatKeys.thread(partnerId) }),
    onError: (error) => toast.add({ type: "error", title: "Could not edit the message", description: error.message }),
  });
}

export function useDeleteMessage(partnerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await apiFetch(`/api/chat/messages/${id}`, { method: "DELETE" })).data,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: chatKeys.thread(partnerId) });
      await queryClient.invalidateQueries({ queryKey: chatKeys.list });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not delete the message", description: error.message }),
  });
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (partnerId: string) => (await apiFetch<{ updated: boolean }>(`/api/chat/with/${partnerId}/read`, { method: "POST" })).data,
    onSuccess: async (result) => {
      if (!result.updated) return;
      await Promise.all([queryClient.invalidateQueries({ queryKey: chatKeys.list }), queryClient.invalidateQueries({ queryKey: chatKeys.unread })]);
    },
  });
}
