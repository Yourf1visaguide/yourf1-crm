"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-fetch";
import { toast } from "@/components/ui/toast";

import type { BranchFormValues, BranchStatusInput } from "../schemas/branch-schema";
import { branchKeys } from "./branch-keys";

type BranchRef = { id: string; name: string; branchCode: string };

function useInvalidateBranches() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: branchKeys.all });
}

export function useCreateBranch() {
  const invalidate = useInvalidateBranches();

  return useMutation({
    // settingsFrom: null = company defaults; a branch id = copy that branch's own settings.
    mutationFn: async ({ values, settingsFrom = null }: { values: BranchFormValues; settingsFrom?: string | null }) =>
      (await apiFetch<BranchRef>("/api/branches", { method: "POST", body: JSON.stringify({ ...values, settingsFrom }) })).data,

    onSuccess: async (branch) => {
      await invalidate();
      toast.add({ type: "info", title: "Branch created", description: `${branch.name} has been created.` });
    },
  });
}

export function useUpdateBranch() {
  const invalidate = useInvalidateBranches();

  return useMutation({
    mutationFn: async ({ branchId, values }: { branchId: string; values: BranchFormValues }) =>
      (await apiFetch<BranchRef>(`/api/branches/${branchId}`, { method: "PATCH", body: JSON.stringify(values) })).data,

    onSuccess: async (branch) => {
      await invalidate();
      toast.add({ type: "info", title: "Branch updated", description: `${branch.name} has been updated.` });
    },
  });
}

export function useDeleteBranch() {
  const invalidate = useInvalidateBranches();

  return useMutation({
    mutationFn: async (branchId: string) =>
      (await apiFetch<{ id: string }>(`/api/branches/${branchId}`, { method: "DELETE" })).data,

    onSuccess: async () => {
      await invalidate();
      toast.add({ type: "info", title: "Branch deleted", description: "The empty branch has been permanently deleted." });
    },
  });
}

export function useSetBranchStatus() {
  const invalidate = useInvalidateBranches();

  return useMutation({
    mutationFn: async ({ branchId, input }: { branchId: string; input: BranchStatusInput }) =>
      (await apiFetch<{ id: string; isActive: boolean }>(`/api/branches/${branchId}/status`, {
        method: "POST",
        body: JSON.stringify(input),
      })).data,

    onSuccess: async (result) => {
      await invalidate();
      toast.add({
        type: "info",
        title: result.isActive ? "Branch activated" : "Branch deactivated",
        description: result.isActive
          ? "Staff of this branch can use the CRM again."
          : "The branch is now read-only and its staff are locked out.",
      });
    },

    onError: (error) => {
      toast.add({ title: "Could not change branch status", description: error.message });
    },
  });
}
