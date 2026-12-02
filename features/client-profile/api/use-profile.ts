"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";
import { notificationKeys } from "@/features/notifications/api/use-notifications";

import type { EditableSection, NewLeadInput } from "../schemas";
import type { ProfileNote } from "../server/profile-notes";
import type { TimelineEvent } from "../server/profile-timeline";
import type { ClientProfile } from "../types";

export type ProfileResponse = ClientProfile & { versions: Partial<Record<EditableSection, string>> };
export type MentionPerson = { id: string; name: string; username: string | null; roles: string[] };

export const profileKeys = {
  all: ["client-profile"] as const,
  profile: (clientId: string, leadId: string | null) => [...profileKeys.all, clientId, "profile", leadId] as const,
  timeline: (clientId: string, leadId: string | null) => [...profileKeys.all, clientId, "timeline", leadId] as const,
  notes: (clientId: string, focus: string | null) => [...profileKeys.all, clientId, "notes", focus] as const,
  mentions: (clientId: string, query: string) => [...profileKeys.all, clientId, "mentions", query] as const,
};

const json = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

export function useClientProfile(clientId: string, leadId: string | null) {
  return useQuery({
    queryKey: profileKeys.profile(clientId, leadId),
    queryFn: async () => (await apiFetch<ProfileResponse>(`/api/clients/${clientId}/profile${leadId ? `?lead=${leadId}` : ""}`)).data,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useTimeline(clientId: string, leadId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: profileKeys.timeline(clientId, leadId),
    queryFn: async () => (await apiFetch<TimelineEvent[]>(`/api/clients/${clientId}/timeline${leadId ? `?lead=${leadId}` : ""}`)).data,
    enabled,
  });
}

export function useNotes(clientId: string, focus: string | null) {
  return useInfiniteQuery({
    queryKey: profileKeys.notes(clientId, focus),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam);
      if (focus) params.set("focus", focus);
      return (await apiFetch<{ items: ProfileNote[]; nextCursor: string | null }>(`/api/clients/${clientId}/notes?${params.toString()}`)).data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useMentionSearch(clientId: string, query: string | null) {
  return useQuery({
    queryKey: profileKeys.mentions(clientId, query ?? ""),
    queryFn: async () => (await apiFetch<MentionPerson[]>(`/api/clients/${clientId}/mentions?q=${encodeURIComponent(query ?? "")}`)).data,
    enabled: query !== null,
    staleTime: 60_000,
  });
}

/** Everything on the profile may change after a write: refresh it all (cheap, one client). */
function useRefreshProfile(clientId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: [...profileKeys.all, clientId] }),
      queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
    ]);
}

export function useSaveSection(clientId: string) {
  const refresh = useRefreshProfile(clientId);
  return useMutation({
    mutationFn: async ({ section, version, data }: { section: EditableSection; version: string; data: unknown }) =>
      (await apiFetch<{ version: string; changed: boolean }>(`/api/clients/${clientId}/sections/${section}`, { method: "PATCH", body: JSON.stringify({ version, data }) })).data,
    onSuccess: async (result) => {
      await refresh();
      toast.add({ type: "success", title: result.changed ? "Saved" : "Nothing changed" });
    },
  });
}

export function useCreateNote(clientId: string) {
  const refresh = useRefreshProfile(clientId);
  return useMutation({
    mutationFn: async (input: { leadId: string | null; body: string; followUp: { assigneeId: string; dueAt: string } | null }) =>
      (await apiFetch<{ id: string }>(`/api/clients/${clientId}/notes`, json(input))).data,
    onSuccess: () => refresh(),
  });
}

export function useUpdateNote(clientId: string) {
  const refresh = useRefreshProfile(clientId);
  return useMutation({
    mutationFn: async ({ noteId, type }: { noteId: string; type: "complete_follow_up" | "reopen_follow_up" | "hide" }) =>
      (await apiFetch<{ id: string }>(`/api/clients/${clientId}/notes/${noteId}`, { method: "PATCH", body: JSON.stringify({ type }) })).data,
    onSuccess: () => refresh(),
    onError: (error) => toast.add({ title: "Could not update", description: error.message }),
  });
}

export function useStartNewLead(clientId: string) {
  const refresh = useRefreshProfile(clientId);
  return useMutation({
    mutationFn: async (input: NewLeadInput) => (await apiFetch<{ leadId: string; leadCode: string }>(`/api/clients/${clientId}/leads`, json(input))).data,
    onSuccess: async (result) => {
      await refresh();
      toast.add({ type: "success", title: "New lead started", description: result.leadCode });
    },
  });
}
