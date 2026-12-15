"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { useBranchContext } from "@/providers/branch-provider";
import { leadKeys } from "@/features/clients/api/lead-query-keys";
import { notificationKeys } from "@/features/notifications/api/use-notifications";

import type { LeadActionInput, LeadWorkListQuery } from "../schemas";
import type { LeadWorkListResponse } from "../types";
import type { LeadWorkView } from "../views";

export const leadWorkKeys = {
  all: ["lead-work"] as const,
  list: (view: LeadWorkView, branchId: string, query: Partial<LeadWorkListQuery>) => [...leadWorkKeys.all, view, branchId, query] as const,
};

export function useLeadWork(view: LeadWorkView, query: Partial<LeadWorkListQuery>) {
  const { selectedBranchId, isReady } = useBranchContext();

  return useQuery({
    queryKey: leadWorkKeys.list(view, selectedBranchId ?? "__unselected__", query),
    queryFn: async () => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== "") params.set(key, String(value));
      }
      const response = await apiFetch<LeadWorkListResponse>(`/api/lead-work/${view}?${params.toString()}`, {
        headers: branchHeaders(selectedBranchId as string),
      });
      return response.data;
    },
    // Never show the previous branch's rows while the new branch loads.
    enabled: isReady && selectedBranchId !== null,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

/** One mutation for every lead action; refreshes the sections, Clients and notification badges. */
export function useLeadAction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ leadId, input }: { leadId: string; input: LeadActionInput; successMessage?: string }) => {
      const response = await apiFetch<{ leadId: string; status: string }>(`/api/leads/${encodeURIComponent(leadId)}/actions`, {
        method: "POST",
        body: JSON.stringify(input),
      });
      return response.data;
    },
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: leadWorkKeys.all }),
        queryClient.invalidateQueries({ queryKey: leadKeys.all }),
        queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
        // An open client profile (header, timeline) shows the change too.
        queryClient.invalidateQueries({ queryKey: ["client-profile"] }),
        // Logging a call / visit clears it from the due-call bar.
        queryClient.invalidateQueries({ queryKey: ["call-tasks"] }),
        // Answering a counselling check-in (or logging a call) clears it from the Action center.
        queryClient.invalidateQueries({ queryKey: ["action-center"] }),
      ]);
      toast.add({ type: "success", title: variables.successMessage ?? "Lead updated" });
    },
    onError: (error) => {
      toast.add({ type: "error", title: "Could not update the lead", description: error.message || "Please try again." });
    },
  });
}
