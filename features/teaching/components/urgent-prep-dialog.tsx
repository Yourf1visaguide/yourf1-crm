"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Siren } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";
import { profileKeys } from "@/features/client-profile/api/use-profile";

/**
 * Filing → Teaching: "the language score is the only thing blocking this file". The student's
 * teacher gets an urgent alert and a task in Action Center → Teaching.
 */
export function UrgentPrepDialog({ clientId, leadId, onClose }: { clientId: string; leadId: string; onClose: () => void }) {
  const [note, setNote] = useState("");
  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: () => apiFetch("/api/clients/" + clientId + "/teaching/urgent?" + new URLSearchParams({ lead: leadId }), { method: "POST", body: JSON.stringify({ note }) }),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: [...profileKeys.all, clientId] }), queryClient.invalidateQueries({ queryKey: ["notifications"] })]);
      toast.add({ type: "success", title: "Teacher alerted", description: "The teacher sees an urgent prep request." });
      onClose();
    },
  });

  return (
    <FormDialog open onOpenChange={onClose} title="Urgent prep request" icon={<Siren className="size-5" />}
      description="Use this when the language score is the only thing blocking the file submission. The student's teacher is alerted at once."
      submitLabel="Alert the teacher" pending={send.isPending} submitDisabled={note.trim().length < 3} onSubmit={() => send.mutate()}>
      <Field>
        <FieldLabel htmlFor="urgent-prep-note">What is needed, by when?</FieldLabel>
        <Textarea id="urgent-prep-note" value={note} maxLength={300} rows={3} onChange={(event) => setNote(event.target.value)}
          placeholder="e.g. University needs IELTS Writing 6.5; file must go by 20 Jan" />
      </Field>
      {send.error && <p role="alert" className="text-sm text-destructive">{send.error.message}</p>}
    </FormDialog>
  );
}
