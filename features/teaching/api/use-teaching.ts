"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { useBranchContext } from "@/providers/branch-provider";

import type { RecordInput } from "../schemas";
import type { loadRoster, loadToday } from "../server/roster";

export type Roster = Awaited<ReturnType<typeof loadRoster>>;
export type TeachingStudent = Roster["students"][number];
export type TeachingDay = TeachingStudent["days"][number];
export type TodayClass = Awaited<ReturnType<typeof loadToday>>;
export type TodayStudent = TodayClass["students"][number];

export const teachingKeys = {
  all: ["teaching"] as const,
  today: (branch: string) => ["teaching", "today", branch] as const,
};

/** "Today's class": every sprint running today (teacher: own students; Admin: the branch). */
export function useTodayClass() {
  const { selectedBranchId, isReady } = useBranchContext();
  return useQuery({
    queryKey: teachingKeys.today(selectedBranchId ?? "all"),
    queryFn: async () => (await apiFetch<TodayClass>("/api/teaching?view=today", { headers: branchHeaders(selectedBranchId) })).data,
    enabled: isReady && selectedBranchId !== null,
  });
}

/** Save anything on a sprint (attendance, flag, log, mock test, target, exam). */
export function useTeachingRecord(enrollmentId: string, successTitle = "Saved") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: RecordInput) => (await apiFetch("/api/teaching/" + enrollmentId, { method: "PATCH", body: JSON.stringify(input) })).data,
    onSuccess: async () => {
      await Promise.all([teachingKeys.all, ["action-center"], ["notifications"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      toast.add({ type: "success", title: successTitle });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not save", description: error.message }),
  });
}

/**
 * Mark several student-days as "no class" (OFF) in one go: a holiday today, or earlier days nobody
 * marked (those can only become "no class"). One request per student-day, each checked and audited.
 */
export function useMarkNoClass() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (days: { enrollmentId: string; date: string; modes: { deliveryMode: "ONLINE" | "OFFLINE"; studyMode: "GROUP" | "SPECIAL_ATTENTION" } }[]) => {
      let failed = 0;
      for (const day of days) {
        const input: RecordInput = { type: "attendance", date: day.date, attendance: "OFF", ...day.modes, disciplineFlag: false };
        try {
          await apiFetch("/api/teaching/" + day.enrollmentId, { method: "PATCH", body: JSON.stringify(input) });
        } catch {
          failed += 1;
        }
      }
      return { saved: days.length - failed, failed };
    },
    onSuccess: async ({ saved, failed }) => {
      await Promise.all([teachingKeys.all, ["action-center"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      if (failed) toast.add({ type: "error", title: "Some days were not saved", description: `${saved} saved, ${failed} could not be saved. Refresh and try again.` });
      else toast.add({ type: "success", title: saved === 1 ? "Marked as no class" : `${saved} days marked as no class` });
    },
  });
}

/** "Exam in 12 days" / "Exam today" / "Exam was 3 days ago". */
export function examCountdown(examDate: string | null, today: string) {
  if (!examDate) return null;
  const days = Math.round((Date.parse(examDate + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000);
  if (days === 0) return "Exam today";
  if (days > 0) return `Exam in ${days} day${days === 1 ? "" : "s"}`;
  return `Exam was ${-days} day${days === -1 ? "" : "s"} ago`;
}

export const formatScore = (value: number | null | undefined, courseType: "IELTS" | "PTE") =>
  value === null || value === undefined ? "—" : courseType === "IELTS" ? value.toFixed(1) : String(Math.round(value));
