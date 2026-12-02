"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";
import { toast } from "@/components/ui/toast";

import type { InboundEventListResponse } from "./types";

export type InboundEventFilters = { status?: string; source?: string; page: number };

const inboundEventKeys = {
  all: ["inbound-events"] as const,
  list: (filters: InboundEventFilters) => ["inbound-events", "list", filters] as const,
};

export function useInboundEvents(filters: InboundEventFilters) {
  return useQuery({
    queryKey: inboundEventKeys.list(filters),
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(filters.page) });
      if (filters.status) params.set("status", filters.status);
      if (filters.source) params.set("source", filters.source);
      return (await apiFetch<InboundEventListResponse>(`/api/integrations/events?${params}`)).data;
    },
    placeholderData: keepPreviousData,
    staleTime: 10 * 1000,
    retry: false,
  });
}

export function useReprocessInboundEvent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      (await apiFetch<{ id: string }>(`/api/integrations/events/${id}/reprocess`, { method: "POST" })).data,

    onSuccess: async () => {
      toast.add({ type: "info", title: "Event queued", description: "It is being processed again. Refresh in a few seconds." });
      await queryClient.invalidateQueries({ queryKey: inboundEventKeys.all });
    },

    onError: (error) => {
      toast.add({ title: "Could not reprocess event", description: error.message });
    },
  });
}
