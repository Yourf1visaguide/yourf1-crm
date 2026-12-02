"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";

import { apiFetch } from "@/lib/api-fetch";
import { branchHeaders } from "@/lib/branch/branch-headers";
import { leadKeys } from "./lead-query-keys";
import type { CreateLeadInput } from "../schemas/leads-schema";
import type { LeadCreatedResponse } from "../types";

export function useCreateLead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateLeadInput): Promise<LeadCreatedResponse> => {
      // Branch header = the lead's branch, so the server verifies access to it.
      const response = await apiFetch<LeadCreatedResponse>("/api/leads", {
        method: "POST",
        headers: branchHeaders(input.branchId),
        body: JSON.stringify(input),
      });
      return response.data;
    },
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: leadKeys.all });
      toast.add({
        type: "info",
        title: "Lead created",
        description: `${data.leadCode} has been created successfully.`,
      });
    },
    onError: (error) => {
      toast.add({
        title: "Unable to create lead",
        description: error.message || "Something went wrong. Please try again.",
      });
    },
  });
}
