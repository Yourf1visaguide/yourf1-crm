"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";
import type { ApplicationType } from "@/prisma/generated/prisma/enums";

import type { CreateRequirementInput, RequirementList, UpdateRequirementInput } from "../schemas";

const listKey = ["settings", "documents"] as const;

/** Settings → Documents (Admin). */
export function useDocumentList() {
  return useQuery({
    queryKey: listKey,
    queryFn: async () => (await apiFetch<RequirementList>("/api/settings/documents")).data,
  });
}

function useListMutation<T>(fn: (input: T) => Promise<unknown>, success: string | ((input: T, data: unknown) => string), errorTitle: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (data, input) => {
      await queryClient.invalidateQueries({ queryKey: listKey });
      toast.add({ type: "success", title: typeof success === "string" ? success : success(input, data) });
    },
    onError: async (error) => {
      await queryClient.invalidateQueries({ queryKey: listKey });
      toast.add({ type: "error", title: errorTitle, description: error.message });
    },
  });
}

export function useCreateDocumentRequirement() {
  return useListMutation(
    async (input: CreateRequirementInput) => (await apiFetch("/api/settings/documents", { method: "POST", body: JSON.stringify(input) })).data,
    "Document added",
    "Could not add the document",
  );
}

export function useUpdateDocumentRequirement() {
  return useListMutation(
    async (input: { id: string; values: UpdateRequirementInput }) =>
      (await apiFetch(`/api/settings/documents/${input.id}`, { method: "PATCH", body: JSON.stringify(input.values) })).data,
    "Saved",
    "Could not save",
  );
}

export function useDeleteDocumentRequirement() {
  return useListMutation(
    async (id: string) => (await apiFetch(`/api/settings/documents/${id}`, { method: "DELETE" })).data,
    "Removed from the list",
    "Could not remove",
  );
}

export function useReorderDocumentRequirements() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { applicationType: ApplicationType; ids: string[] }) =>
      (await apiFetch("/api/settings/documents/order", { method: "PUT", body: JSON.stringify(input) })).data,
    // Move the rows at once; the server answer confirms (or the list reloads on error).
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const previous = queryClient.getQueryData<RequirementList>(listKey);
      if (previous) {
        const order = new Map(input.ids.map((id, index) => [id, (index + 1) * 10]));
        queryClient.setQueryData<RequirementList>(listKey, {
          ...previous,
          items: previous.items.map((item) => (order.has(item.id) ? { ...item, sortOrder: order.get(item.id) as number } : item)).sort((a, b) => a.sortOrder - b.sortOrder),
        });
      }
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(listKey, context.previous);
      toast.add({ type: "error", title: "Could not change the order", description: error.message });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: listKey }),
  });
}

export function useLoadStartingList() {
  return useListMutation(
    async (applicationType: ApplicationType) =>
      (await apiFetch<{ added: number }>("/api/settings/documents/starting-list", { method: "POST", body: JSON.stringify({ applicationType }) })).data,
    (_input, data) => {
      const added = (data as { added: number }).added;
      return added ? `${added} suggested document(s) added` : "The list already has all suggested documents";
    },
    "Could not load the list",
  );
}
