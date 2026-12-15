"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleStop } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-fetch";

import { STOP_REASONS } from "../schemas";

type Reason = keyof typeof STOP_REASONS;
const REASON_ITEMS = (Object.keys(STOP_REASONS) as Reason[]).map((value) => ({ value, label: STOP_REASONS[value] }));

/** Stop (teacher / Admin) or resume (Admin) a sprint. */
export function useSprintStatus(enrollmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { action: "stop"; reason: Reason; note?: string } | { action: "resume" }) =>
      apiFetch("/api/teaching/" + enrollmentId + "/status", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: async (_data, input) => {
      await Promise.all([["teaching"], ["action-center"], ["notifications"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      toast.add({ type: "success", title: input.action === "stop" ? "Sprint stopped" : "Sprint resumed" });
    },
    onError: (error) => toast.add({ type: "error", title: "Could not save", description: error.message }),
  });
}

export function StopSprintDialog({ enrollmentId, studentName, onClose }: { enrollmentId: string; studentName: string; onClose: () => void }) {
  const [reason, setReason] = useState<Reason | "">("");
  const [note, setNote] = useState("");
  const status = useSprintStatus(enrollmentId);

  return (
    <FormDialog open onOpenChange={onClose} title="Stop sprint" icon={<CircleStop className="size-5" />}
      description={`${studentName}'s sprint ends now. Attendance can no longer be marked, open parent calls and urgent prep are cancelled, and the counsellor is told. Only Admin can resume it.`}
      submitLabel="Stop sprint" pending={status.isPending} submitDisabled={!reason}
      onSubmit={() => reason && status.mutate({ action: "stop", reason, note: note.trim() || undefined }, { onSuccess: onClose })}>
      <Field><FieldLabel htmlFor="stop-reason">Reason</FieldLabel>
        <Select items={REASON_ITEMS} value={reason || null} onValueChange={(value) => value && setReason(value as Reason)}>
          <SelectTrigger id="stop-reason" className="w-full"><SelectValue placeholder="Select the reason" /></SelectTrigger>
          <SelectContent>{REASON_ITEMS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <Field><FieldLabel htmlFor="stop-note">Note (optional)</FieldLabel>
        <Textarea id="stop-note" value={note} maxLength={200} rows={2} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Family moved to another city" />
      </Field>
    </FormDialog>
  );
}
