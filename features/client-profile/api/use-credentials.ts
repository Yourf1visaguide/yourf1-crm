"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";

import type { CreateCredentialInput, CredentialList, RevealedCredential, UpdateCredentialInput } from "../credential-schemas";
import { profileKeys } from "./use-profile";

const credentialKeys = {
  list: (clientId: string, leadId: string) => [...profileKeys.all, clientId, "credentials", leadId] as const,
};

/** The lead's application accounts (no secrets). Filing + Admin. */
export function useCredentials(clientId: string, leadId: string) {
  return useQuery({
    queryKey: credentialKeys.list(clientId, leadId),
    queryFn: async () => (await apiFetch<CredentialList>(`/api/clients/${clientId}/credentials?lead=${encodeURIComponent(leadId)}`)).data,
    retry: false,
  });
}

function useRefresh(clientId: string) {
  const queryClient = useQueryClient();
  // Credentials and the timeline (the change is recorded there).
  return () => queryClient.invalidateQueries({ queryKey: [...profileKeys.all, clientId] });
}

export function useSaveCredential(clientId: string) {
  const refresh = useRefresh(clientId);
  return useMutation({
    mutationFn: async (input: { id?: string; values: CreateCredentialInput | UpdateCredentialInput }) =>
      input.id
        ? (await apiFetch(`/api/clients/${clientId}/credentials/${input.id}`, { method: "PATCH", body: JSON.stringify(input.values) })).data
        : (await apiFetch(`/api/clients/${clientId}/credentials`, { method: "POST", body: JSON.stringify(input.values) })).data,
    onSuccess: async (_data, input) => {
      await refresh();
      toast.add({ type: "success", title: input.id ? "Credential updated" : "Credential saved" });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not save the credential", description: error.message }),
  });
}

export function useDeleteCredential(clientId: string) {
  const refresh = useRefresh(clientId);
  return useMutation({
    mutationFn: async (credentialId: string) => (await apiFetch(`/api/clients/${clientId}/credentials/${credentialId}`, { method: "DELETE" })).data,
    onSuccess: async () => {
      await refresh();
      toast.add({ type: "success", title: "Credential deleted" });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not delete the credential", description: error.message }),
  });
}

/** Decrypt one credential (audited on the server). The result is kept only in the row, briefly. */
export function useRevealCredential(clientId: string) {
  return useMutation({
    mutationFn: async (credentialId: string) =>
      (await apiFetch<RevealedCredential>(`/api/clients/${clientId}/credentials/${credentialId}/reveal`, { method: "POST" })).data,
    onError: (error) => toast.add({ type: "error", title: "Could not reveal", description: error.message }),
  });
}
