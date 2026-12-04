"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { useBranchContext } from "@/providers/branch-provider";
import { usePermission } from "@/hooks/use-permission";
import { notificationKeys } from "@/features/notifications/api/use-notifications";

import type { CreateOfficeReportInput, OfficeReport } from "../schemas/office-reports-schema";
import type { FixedOfficeIssueItem, OfficeIssueItem, OfficeToday } from "../types";
import { officeReportKeys } from "./office-report-query-keys";

const todayKey = [...officeReportKeys.all, "today"] as const;
const issuesKey = (branchId: string) => [...officeReportKeys.all, "issues", branchId] as const;

/** Today's morning / evening report of my office and what is due. */
export function useOfficeToday() {
  const canCreate = usePermission("OFFICE_REPORT_CREATE");
  return useQuery({
    queryKey: todayKey,
    queryFn: async () => (await apiFetch<OfficeToday>("/api/office-reports/today")).data,
    enabled: canCreate,
    retry: false,
  });
}

/** Open office issues of the branch selected in the header. */
export function useOfficeIssues() {
  const { selectedBranchId, isReady } = useBranchContext();
  return useQuery({
    queryKey: issuesKey(selectedBranchId ?? "__unselected__"),
    queryFn: async () => (await apiFetch<OfficeIssueItem[]>("/api/office-reports/issues", { headers: branchHeaders(selectedBranchId as string) })).data,
    enabled: isReady && selectedBranchId !== null,
    retry: false,
  });
}

/** Issues fixed in the last 30 days (how, by whom, when), loaded when the tab is opened. */
export function useFixedOfficeIssues(enabled: boolean) {
  const { selectedBranchId, isReady } = useBranchContext();
  return useQuery({
    queryKey: [...issuesKey(selectedBranchId ?? "__unselected__"), "fixed"],
    queryFn: async () =>
      (await apiFetch<FixedOfficeIssueItem[]>("/api/office-reports/issues?status=fixed", { headers: branchHeaders(selectedBranchId as string) })).data,
    enabled: enabled && isReady && selectedBranchId !== null,
    retry: false,
  });
}

/** Reports and issues changed: lists, today, issues and the sidebar number. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: officeReportKeys.all }),
      queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
    ]);
}

/** Correct today's report (same-day only). */
export function useUpdateOfficeReport() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ reportId, values }: { reportId: string; values: CreateOfficeReportInput }) =>
      (await apiFetch<OfficeReport>(`/api/office-reports/${encodeURIComponent(reportId)}`, { method: "PUT", body: JSON.stringify(values) })).data,
    onSuccess: async () => {
      await refresh();
      toast.add({ type: "success", title: "Report corrected" });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not correct the report", description: error.message }),
  });
}

/** Mark an open issue as fixed. */
export function useResolveOfficeIssue() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ issueId, note }: { issueId: string; note: string }) =>
      (await apiFetch<{ id: string }>(`/api/office-reports/issues/${encodeURIComponent(issueId)}`, { method: "PATCH", body: JSON.stringify({ note }) })).data,
    onSuccess: async () => {
      await refresh();
      toast.add({ type: "success", title: "Issue resolved" });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not resolve the issue", description: error.message }),
  });
}
