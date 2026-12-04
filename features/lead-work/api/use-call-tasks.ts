"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { usePermission } from "@/hooks/use-permission";
import { apiFetch } from "@/lib/api-fetch";

import type { MyCallTask, MyCallTasksResponse } from "../types";

export const callTaskKeys = {
  all: ["call-tasks"] as const,
  mine: () => [...callTaskKeys.all, "mine"] as const,
};

/**
 * My due and upcoming calls. Refreshed every minute and when the tab gets focus; the bar decides
 * locally (every few seconds) which ones are due, so a call appears on time without a refetch.
 */
export function useMyCallTasks() {
  const canCall = usePermission("TELECALLING_READ");
  return useQuery({
    queryKey: callTaskKeys.mine(),
    queryFn: async () => (await apiFetch<MyCallTasksResponse>("/api/call-tasks")).data,
    enabled: canCall,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function useSnoozeCallTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (taskId: string) =>
      (await apiFetch<{ id: string; snoozedUntil: string }>(`/api/call-tasks/${encodeURIComponent(taskId)}`, { method: "PATCH", body: JSON.stringify({ action: "snooze" }) })).data,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: callTaskKeys.all });
    },
    onError: (error) => {
      toast.add({ type: "error", title: "Could not snooze", description: error.message || "Please try again." });
    },
  });
}

/** Due now = due time passed and not snoozed (or the snooze is over). */
export function isDueNow(task: MyCallTask, now: number) {
  return new Date(task.dueAt).getTime() <= now && (!task.snoozedUntil || new Date(task.snoozedUntil).getTime() <= now);
}
