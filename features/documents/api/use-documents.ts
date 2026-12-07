"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";
import { profileKeys } from "@/features/client-profile/api/use-profile";

import type { AddDocumentInput, DocumentChecklist, ReviewDocumentInput } from "../schemas";

const documentKeys = {
  list: (clientId: string, leadId: string) => [...profileKeys.all, clientId, "documents", leadId] as const,
};

/** Authenticated URL of one uploaded file (access re-checked on every view). */
export function documentFileUrl(clientId: string, versionId: string, download = false) {
  return `/api/clients/${clientId}/documents/files/${versionId}${download ? "?download=1" : ""}`;
}

/** The converted lead's checklist. Reception, Filing, Admin. */
export function useDocuments(clientId: string, leadId: string) {
  return useQuery({
    queryKey: documentKeys.list(clientId, leadId),
    queryFn: async () => (await apiFetch<DocumentChecklist>(`/api/clients/${clientId}/documents?lead=${encodeURIComponent(leadId)}`)).data,
    retry: false,
  });
}

function useRefresh(clientId: string) {
  const queryClient = useQueryClient();
  // The checklist and the timeline (each change is recorded there).
  return () => queryClient.invalidateQueries({ queryKey: [...profileKeys.all, clientId] });
}

export function useUploadDocument(clientId: string) {
  const refresh = useRefresh(clientId);
  return useMutation({
    mutationFn: async (input: { documentId: string; fileId: string }) =>
      (await apiFetch(`/api/clients/${clientId}/documents/${input.documentId}/versions`, { method: "POST", body: JSON.stringify({ fileId: input.fileId }) })).data,
    onSuccess: async () => {
      await refresh();
      toast.add({ type: "success", title: "Document uploaded", description: "Filing has been told to check it." });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not save the document", description: error.message }),
  });
}

export function useReviewDocument(clientId: string) {
  const refresh = useRefresh(clientId);
  return useMutation({
    mutationFn: async (input: { documentId: string; review: ReviewDocumentInput }) =>
      (await apiFetch<{ label: string }>(`/api/clients/${clientId}/documents/${input.documentId}/review`, { method: "POST", body: JSON.stringify(input.review) })).data,
    onSuccess: async (data) => {
      await refresh();
      toast.add({ type: "success", title: `Marked as ${data.label.toLowerCase()}` });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not update the document", description: error.message }),
  });
}

export function useAddDocuments(clientId: string) {
  const refresh = useRefresh(clientId);
  return useMutation({
    mutationFn: async (input: AddDocumentInput) =>
      (await apiFetch<{ added: number }>(`/api/clients/${clientId}/documents`, { method: "POST", body: JSON.stringify(input) })).data,
    onSuccess: async (data) => {
      await refresh();
      toast.add({ type: "success", title: data.added ? `${data.added} document(s) added` : "Nothing new to add" });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not add the document", description: error.message }),
  });
}
