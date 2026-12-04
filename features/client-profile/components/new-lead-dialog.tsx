"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLeadAssignees } from "@/features/clients/api/use-lead-assignees";
import { ApplicationType, Country, LeadSource } from "@/prisma/generated/prisma/enums";

import { useStartNewLead } from "../api/use-profile";
import { enumLabel } from "../fields";
import { newLeadSchema } from "../schemas";

const asOptions = (values: Record<string, string>) => Object.values(values).map((value) => ({ value, label: enumLabel(value) }));
const SOURCES = asOptions(LeadSource);
const TYPES = asOptions(ApplicationType);
const COUNTRIES = [{ value: "__none__", label: "Not decided" }, ...asOptions(Country)];
const ROUTES = [
  { value: "TELECALLING", label: "Telecaller (calls first)" },
  { value: "COUNSELLING", label: "Counsellor (client is here)" },
];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

function Choice({
  items,
  value,
  onChange,
  label,
  placeholder = "Choose...",
  disabled = false,
}: {
  items: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <Select items={items} value={value} onValueChange={(next) => next && onChange(next)} disabled={disabled}>
      <SelectTrigger className="w-full" aria-label={label}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Returning client: start a new lead (the previous one stays as it was). Reception + Admin. */
export function NewLeadDialog({ clientId, branchId, clientName, previousLeadCode, open, onOpenChange }: { clientId: string; branchId: string | null; clientName: string; previousLeadCode: string | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [form, setForm] = React.useState({ source: "WALK_IN", applicationType: "STUDY", preferredCountry: "__none__", assignmentType: "COUNSELLING", assignedToId: "", reason: "" });
  const [error, setError] = React.useState<string | null>(null);
  const assignees = useLeadAssignees(form.assignmentType as "TELECALLING" | "COUNSELLING", branchId ?? "");
  const start = useStartNewLead(clientId);
  const people = (assignees.data ?? []).map((person) => ({ value: person.id, label: person.name }));
  const who = form.assignmentType === "TELECALLING" ? "telecaller" : "counsellor";
  const noPeople = !assignees.isPending && !assignees.isError && people.length === 0;
  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value, ...(key === "assignmentType" ? { assignedToId: "" } : {}) }));

  async function submit() {
    const parsed = newLeadSchema.safeParse({ ...form, preferredCountry: form.preferredCountry === "__none__" ? null : form.preferredCountry });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please complete the form.");
      return;
    }
    try {
      await start.mutateAsync(parsed.data);
      onOpenChange(false);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not start the lead.");
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Start a new lead"
      description={
        <>
          {clientName} is back{previousLeadCode ? ` after ${previousLeadCode}` : ""}. A new lead starts the journey again; the previous lead stays unchanged in the history.
        </>
      }
      icon={<RotateCcw className="size-5" />}
      submitLabel="Start new lead"
      onSubmit={() => void submit()}
      pending={start.isPending}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="How did they come back?">
          <Choice label="Source" items={SOURCES} value={form.source} onChange={set("source")} />
        </Field>
        <Field label="Visa type">
          <Choice label="Visa type" items={TYPES} value={form.applicationType} onChange={set("applicationType")} />
        </Field>
        <Field label="Preferred country">
          <Choice label="Preferred country" items={COUNTRIES} value={form.preferredCountry} onChange={set("preferredCountry")} />
        </Field>
        <Field label="Send to">
          <Choice label="Send to" items={ROUTES} value={form.assignmentType} onChange={set("assignmentType")} />
        </Field>
        <div className="sm:col-span-2">
          <Field label={form.assignmentType === "TELECALLING" ? "Telecaller" : "Counsellor"}>
            <Choice
              label="Assignee"
              items={people}
              value={form.assignedToId}
              onChange={set("assignedToId")}
              disabled={noPeople}
              placeholder={assignees.isPending ? "Loading…" : noPeople ? `No ${who}s in this branch` : `Choose a ${who}`}
            />
            {noPeople && <p className="text-xs text-muted-foreground">Add a {who} to this branch in Users first.</p>}
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Why are they back?">
            <Textarea value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} rows={3} placeholder="e.g. Visa was refused last year; wants to apply for Canada again" />
          </Field>
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
    </FormDialog>
  );
}
