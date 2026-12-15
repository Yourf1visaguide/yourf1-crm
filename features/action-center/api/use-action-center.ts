"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { BACKGROUND_REFRESH_MS } from "@/lib/query-refresh";
import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { useBranchContext } from "@/providers/branch-provider";

import type { ActionCenterData } from "../types";

export const actionCenterKeys = { all: ["action-center"] as const };

/** My required actions, for the selected branch. */
export function useActionCenter() {
  const { selectedBranchId } = useBranchContext();
  return useQuery({
    queryKey: [...actionCenterKeys.all, selectedBranchId ?? "all"],
    queryFn: async () => (await apiFetch<ActionCenterData>("/api/action-center", { headers: branchHeaders(selectedBranchId) })).data,
    refetchInterval: BACKGROUND_REFRESH_MS,
  });
}

/** "Done" on a follow-up (same rule as on the profile: the assignee, the writer or Admin). */
export function useCompleteFollowUp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { clientId: string; noteId: string }) =>
      (await apiFetch(`/api/clients/${input.clientId}/notes/${input.noteId}`, { method: "PATCH", body: JSON.stringify({ type: "complete_follow_up" }) })).data,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: actionCenterKeys.all });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.add({ type: "success", title: "Follow-up done" });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not update the follow-up", description: error.message }),
  });
}

export function useCompleteTeachingAction(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch("/api/teaching/actions/" + id, { method: "PATCH" }),
    onSuccess: async () => {
      await Promise.all([actionCenterKeys.all, ["notifications"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      toast.add({ type: "success", title: "Teaching action completed" });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not complete the action", description: error.message }),
  });
}
