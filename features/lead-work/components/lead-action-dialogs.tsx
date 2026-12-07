"use client";

import * as React from "react";
import { format } from "date-fns";
import { CalendarClock, CheckCircle2, FileCheck2, PhoneCall, UserCheck, XCircle } from "lucide-react";

import { FormDialog } from "@/components/resuable-components/form-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLeadAssignees } from "@/features/clients/api/use-lead-assignees";
import { useBranchContext } from "@/providers/branch-provider";
import type { ApplicationStatus, ApplicationType } from "@/prisma/generated/prisma/enums";

import { FileUpload } from "@/components/resuable-components/file-upload";
import type { UploadedFile } from "@/lib/uploads/upload-purposes";

import { isDueNow, useMyCallTasks } from "../api/use-call-tasks";
import { useLeadAction } from "../api/use-lead-work";
import type { LeadActionInput } from "../schemas";
import type { LeadWorkItem, MyCallTask, MyCallTasksResponse } from "../types";
import { APPLICATION_STATUS_LABEL, CALL_OUTCOMES, CALLBACK_TIME_OUTCOMES, REJECTION_REASONS } from "../views";

export type ActionKind = "log_call" | "visit" | "reject" | "convert" | "application_status" | "assign_telecaller" | "assign_counsellor";

// What a dialog needs to know about the lead (Clients rows have fewer fields than work rows).
export type ActionLead = Pick<LeadWorkItem, "id" | "clientName" | "leadCode"> &
  Partial<Pick<LeadWorkItem, "applicationType" | "applicationStatus" | "openVisit" | "telecaller" | "counsellor">>;

// taskId: the due alert this action clears (from the due-call bar / Due now list).
export type ActionRequest = { kind: ActionKind; lead: ActionLead; taskId?: string };

const APPLICATION_TYPES: { value: ApplicationType; label: string }[] = [
  { value: "STUDY", label: "Study abroad" },
  { value: "TOURIST", label: "Tourist visa" },
];

/** Renders the dialog for the requested action (fresh state each time it opens). */
export function LeadActionDialogs({ request, onClose }: { request: ActionRequest | null; onClose: () => void }) {
  if (!request) return null;
  const props = { lead: request.lead, onClose };
  const key = `${request.kind}:${request.lead.id}`;
  switch (request.kind) {
    case "log_call":
      return <LogCallDialog key={key} {...props} taskId={request.taskId} />;
    case "visit":
      return <VisitDialog key={key} {...props} taskId={request.taskId} />;
    case "reject":
      return <RejectDialog key={key} {...props} />;
    case "convert":
      return <ConvertDialog key={key} {...props} />;
    case "application_status":
      return <ApplicationStatusDialog key={key} {...props} />;
    case "assign_telecaller":
      return <AssignDialog key={key} {...props} assignmentType="TELECALLING" />;
    case "assign_counsellor":
      return <AssignDialog key={key} {...props} assignmentType="COUNSELLING" />;
  }
}

type DialogProps = { lead: ActionLead; onClose: () => void };

/** Submit an action and close on success (errors stay in the dialog via toast). */
function useSubmit(lead: ActionLead, onClose: () => void) {
  const action = useLeadAction();
  const submit = (input: LeadActionInput, successMessage: string) =>
    action.mutate({ leadId: lead.id, input, successMessage }, { onSuccess: onClose });
  return { submit, pending: action.isPending };
}

/**
 * The due alert this dialog clears: the one it was opened from, or (opened from a row / the
 * profile) a due alert of the given kinds for this lead.
 */
function useAlertBeingCleared(leadId: string, explicitTaskId: string | undefined, types: readonly MyCallTask["type"][]) {
  const { data } = useMyCallTasks();
  const [openedAt] = React.useState(() => Date.now());
  if (explicitTaskId) return explicitTaskId;
  return data?.tasks.find((task) => task.lead.id === leadId && types.includes(task.type) && isDueNow(task, openedAt))?.id;
}

/**
 * Screenshot of the phone's call log, required on screen when a due alert is cleared (the server
 * accepts calls without one, so a phone-log integration can replace it later).
 */
function CallProofField({ files, onChange, onUploadingChange }: { files: UploadedFile[]; onChange: (files: UploadedFile[]) => void; onUploadingChange: (uploading: boolean) => void }) {
  return (
    <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
      <Label>Screenshot of your call log *</Label>
      <p className="text-xs text-muted-foreground">This clears a due call alert. Upload a screenshot from your phone showing this call.</p>
      <FileUpload purpose="CALL_PROOF" value={files} onChange={onChange} onUploadingChange={onUploadingChange} />
    </div>
  );
}

function LeadLine({ lead }: { lead: ActionLead }) {
  return (
    <>
      <span className="font-medium text-foreground">{lead.clientName}</span> · <span className="font-mono text-xs">{lead.leadCode}</span>
    </>
  );
}

function NoteField({ value, onChange, label = "Note (optional)" }: { value: string; onChange: (value: string) => void; label?: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor="lead-action-note">{label}</Label>
      <Textarea id="lead-action-note" value={value} onChange={(event) => onChange(event.target.value)} maxLength={1000} rows={3} />
    </div>
  );
}

function ChoiceField<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  id: string;
  label: string;
  value: T | "";
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  placeholder: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select items={options} value={value || null} onValueChange={(next) => next && onChange(next as T)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// ------------------------------------------------------------------------------------- telecalling

function inAnHour() {
  const date = new Date(Date.now() + 60 * 60_000);
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0);
  return format(date, "yyyy-MM-dd'T'HH:mm");
}

/** Warns (does not block) when a call back is planned outside office hours. */
function officeHoursWarning(date: Date | null, office: MyCallTasksResponse["office"] | undefined) {
  if (!date || !office) return null;
  const hhmm = format(date, "HH:mm");
  if (office.weeklyOff.includes(date.getDay())) return "That day is a weekly off. Reception and Admin will not be alerted until the next working day.";
  if (hhmm < office.defaultShift.start || hhmm >= office.defaultShift.end) {
    return `That is outside office hours (${office.defaultShift.start}–${office.defaultShift.end}). You will still be reminded at that time.`;
  }
  return null;
}

function LogCallDialog({ lead, onClose, taskId }: DialogProps & { taskId?: string }) {
  const { submit, pending } = useSubmit(lead, onClose);
  const { data: calls } = useMyCallTasks();
  const [outcome, setOutcome] = React.useState<(typeof CALL_OUTCOMES)[number]["value"] | "">("");
  const [callbackAt, setCallbackAt] = React.useState(inAnHour);
  const [tryAgain, setTryAgain] = React.useState(false);
  const [note, setNote] = React.useState("");
  // Clearing a due call back / missed-visit call: a screenshot of the call log is required.
  const alertTaskId = useAlertBeingCleared(lead.id, taskId, ["LEAD_CALLBACK"]);
  const [proof, setProof] = React.useState<UploadedFile[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const proofMissing = Boolean(alertTaskId) && proof.length === 0;

  const timeRule = outcome ? CALLBACK_TIME_OUTCOMES[outcome] : undefined;
  const wantsTime = timeRule === "required" || (timeRule === "optional" && tryAgain);
  const date = wantsTime && callbackAt ? new Date(callbackAt) : null;
  const validTime = !wantsTime || Boolean(date && !Number.isNaN(date.getTime()));
  const warning = officeHoursWarning(date, calls?.office);

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Log call"
      description={<LeadLine lead={lead} />}
      icon={<PhoneCall className="size-5" />}
      submitLabel="Save call"
      pending={pending}
      submitDisabled={!outcome || !validTime || proofMissing || uploading}
      onSubmit={() =>
        outcome &&
        submit(
          {
            type: "log_call",
            outcome,
            note,
            ...(wantsTime && date ? { callbackAt: date.toISOString() } : {}),
            ...(alertTaskId ? { taskId: alertTaskId } : {}),
            ...(proof[0] ? { proofFileId: proof[0].id } : {}),
          },
          wantsTime ? "Call logged · call back planned" : "Call logged",
        )
      }
    >
      <ChoiceField id="call-outcome" label="Outcome" value={outcome} onChange={setOutcome} options={CALL_OUTCOMES} placeholder="How did the call go?" />
      {alertTaskId && <CallProofField files={proof} onChange={setProof} onUploadingChange={setUploading} />}
      {timeRule === "optional" && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={tryAgain} onChange={(event) => setTryAgain(event.target.checked)} />
          Remind me to try again
        </label>
      )}
      {wantsTime && (
        <div className="space-y-2">
          <Label htmlFor="callback-time">{timeRule === "required" ? "Call back at" : "Try again at"}</Label>
          <Input id="callback-time" type="datetime-local" value={callbackAt} onChange={(event) => setCallbackAt(event.target.value)} />
          <p className={warning ? "text-xs text-amber-700 dark:text-amber-400" : "text-xs text-muted-foreground"}>
            {warning ?? "At that time it appears at the top of every page until you log the call."}
          </p>
        </div>
      )}
      <NoteField value={note} onChange={setNote} />
    </FormDialog>
  );
}

function defaultVisitTime() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(11, 0, 0, 0);
  return format(date, "yyyy-MM-dd'T'HH:mm");
}

function VisitDialog({ lead, onClose, taskId }: DialogProps & { taskId?: string }) {
  const { submit, pending } = useSubmit(lead, onClose);
  const visit = lead.openVisit ?? null;
  const [when, setWhen] = React.useState(() => (visit ? format(new Date(visit.promisedAt), "yyyy-MM-dd'T'HH:mm") : defaultVisitTime()));
  const [note, setNote] = React.useState("");
  const date = when ? new Date(when) : null;
  const valid = Boolean(date && !Number.isNaN(date.getTime()));
  // Clearing a "confirm visit" / "missed visit" alert: a screenshot of the call log is required.
  const alertTaskId = useAlertBeingCleared(lead.id, taskId, ["VISIT_CONFIRMATION", "LEAD_CALLBACK"]);
  const [proof, setProof] = React.useState<UploadedFile[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const blocked = (Boolean(alertTaskId) && proof.length === 0) || uploading;
  const alertProof = { ...(alertTaskId ? { taskId: alertTaskId } : {}), ...(proof[0] ? { proofFileId: proof[0].id } : {}) };

  function updateVisit(change: "confirm" | "not_confirmed" | "missed" | "cancel", message: string) {
    if (visit) submit({ type: "update_visit", visitId: visit.id, change, note, ...alertProof }, message);
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={visit ? "Visit" : "Schedule visit"}
      description={<LeadLine lead={lead} />}
      icon={<CalendarClock className="size-5" />}
      submitLabel={visit ? "Reschedule" : "Schedule visit"}
      pending={pending}
      submitDisabled={!valid || blocked}
      onSubmit={() => date && submit({ type: "schedule_visit", promisedAt: date.toISOString(), note, ...alertProof }, visit ? "Visit rescheduled" : "Visit scheduled")}
    >
      {alertTaskId && <CallProofField files={proof} onChange={setProof} onUploadingChange={setUploading} />}
      {visit && (
        <div className="space-y-3 rounded-xl border bg-muted/30 p-3">
          <p className="text-sm">
            Visit on <span className="font-semibold">{format(new Date(visit.promisedAt), "dd MMM yyyy, hh:mm a")}</span>
            <span className="ml-2 text-xs text-muted-foreground">({visit.status.replaceAll("_", " ").toLowerCase()})</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={pending || blocked} onClick={() => updateVisit("confirm", "Visit confirmed")}>
              <CheckCircle2 className="mr-1.5 size-4" /> Confirmed
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={pending || blocked} onClick={() => updateVisit("not_confirmed", "Marked not reachable")}>
              Not reachable
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={pending || blocked} onClick={() => updateVisit("missed", "Marked as missed")}>
              Didn&apos;t come
            </Button>
            <Button type="button" size="sm" variant="outline" className="text-destructive" disabled={pending || blocked} onClick={() => updateVisit("cancel", "Visit cancelled")}>
              <XCircle className="mr-1.5 size-4" /> Cancel visit
            </Button>
          </div>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="visit-time">{visit ? "New date and time" : "Date and time"}</Label>
        <Input id="visit-time" type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} />
        <p className="text-xs text-muted-foreground">A &quot;confirm visit&quot; call is due at the start of your shift the day before. If it is not confirmed in time, Reception and Admin are told.</p>
      </div>
      <NoteField value={note} onChange={setNote} />
    </FormDialog>
  );
}

function RejectDialog({ lead, onClose }: DialogProps) {
  const { submit, pending } = useSubmit(lead, onClose);
  const [reason, setReason] = React.useState<(typeof REJECTION_REASONS)[number]["value"] | "">("");
  const [note, setNote] = React.useState("");

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Reject lead"
      description={<LeadLine lead={lead} />}
      icon={<XCircle className="size-5" />}
      submitLabel="Reject"
      destructive
      pending={pending}
      submitDisabled={!reason}
      onSubmit={() => reason && submit({ type: "reject", reason, note }, "Lead rejected")}
    >
      <ChoiceField id="reject-reason" label="Reason" value={reason} onChange={setReason} options={REJECTION_REASONS} placeholder="Choose a reason" />
      <NoteField value={note} onChange={setNote} />
    </FormDialog>
  );
}

// ------------------------------------------------------------------------------------- counselling

function ConvertDialog({ lead, onClose }: DialogProps) {
  const { submit, pending } = useSubmit(lead, onClose);
  const needsType = !lead.applicationType;
  const [applicationType, setApplicationType] = React.useState<ApplicationType | "">("");
  const [note, setNote] = React.useState("");

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Convert lead"
      description={
        <>
          <LeadLine lead={lead} />
          <span className="mt-1 block">The student is registered and the lead moves to Filing. It stays in your Converted tab.</span>
        </>
      }
      icon={<UserCheck className="size-5" />}
      submitLabel="Convert"
      pending={pending}
      submitDisabled={needsType && !applicationType}
      onSubmit={() => submit({ type: "convert", applicationType: applicationType || undefined, note }, "Lead converted")}
    >
      {needsType && (
        <ChoiceField id="convert-type" label="Application type" value={applicationType} onChange={setApplicationType} options={APPLICATION_TYPES} placeholder="Study abroad or tourist visa?" />
      )}
      <NoteField value={note} onChange={setNote} />
    </FormDialog>
  );
}

// ------------------------------------------------------------------------------------- filing

const APPLICATION_STATUS_OPTIONS = (Object.keys(APPLICATION_STATUS_LABEL) as ApplicationStatus[]).map((value) => ({
  value,
  label: APPLICATION_STATUS_LABEL[value],
}));

function ApplicationStatusDialog({ lead, onClose }: DialogProps) {
  const { submit, pending } = useSubmit(lead, onClose);
  const needsType = !lead.applicationType;
  const [status, setStatus] = React.useState<ApplicationStatus | "">("");
  const [applicationType, setApplicationType] = React.useState<ApplicationType | "">("");
  const [note, setNote] = React.useState("");
  const options = APPLICATION_STATUS_OPTIONS.filter((option) => option.value !== lead.applicationStatus);

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Update application"
      description={
        <>
          <LeadLine lead={lead} />
          {lead.applicationStatus && <span className="mt-1 block">Now: {APPLICATION_STATUS_LABEL[lead.applicationStatus]}</span>}
        </>
      }
      icon={<FileCheck2 className="size-5" />}
      submitLabel="Update"
      pending={pending}
      submitDisabled={!status || (needsType && !applicationType)}
      onSubmit={() => status && submit({ type: "application_status", status, applicationType: applicationType || undefined, note }, "Application updated")}
    >
      {needsType && (
        <ChoiceField id="app-type" label="Application type" value={applicationType} onChange={setApplicationType} options={APPLICATION_TYPES} placeholder="Study abroad or tourist visa?" />
      )}
      <ChoiceField id="app-status" label="New status" value={status} onChange={setStatus} options={options} placeholder="Choose status" />
      <NoteField value={note} onChange={setNote} />
    </FormDialog>
  );
}

// ------------------------------------------------------------------------------------- assignment

function AssignDialog({ lead, onClose, assignmentType }: DialogProps & { assignmentType: "TELECALLING" | "COUNSELLING" }) {
  const { submit, pending } = useSubmit(lead, onClose);
  const { selectedBranchId } = useBranchContext();
  const assignees = useLeadAssignees(assignmentType, selectedBranchId ?? "");
  const current = assignmentType === "TELECALLING" ? lead.telecaller : lead.counsellor;
  const [assignedToId, setAssignedToId] = React.useState("");
  const [note, setNote] = React.useState("");
  const options = (assignees.data ?? []).filter((user) => user.id !== current?.id).map((user) => ({ value: user.id, label: user.name }));
  const who = assignmentType === "TELECALLING" ? "telecaller" : "counsellor";

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={current ? `Change ${who}` : `Assign ${who}`}
      description={
        <>
          <LeadLine lead={lead} />
          {current && <span className="mt-1 block">Now: {current.name}</span>}
        </>
      }
      icon={<UserCheck className="size-5" />}
      submitLabel="Assign"
      pending={pending}
      submitDisabled={!assignedToId}
      onSubmit={() => submit({ type: "assign", assignmentType, assignedToId, note }, `${who[0].toUpperCase()}${who.slice(1)} assigned`)}
    >
      <ChoiceField
        id="assignee"
        label={who[0].toUpperCase() + who.slice(1)}
        value={assignedToId}
        onChange={setAssignedToId}
        options={options}
        placeholder={assignees.isPending ? "Loading..." : options.length ? `Choose a ${who}` : `No ${who}s in this branch`}
      />
      <NoteField value={note} onChange={setNote} />
    </FormDialog>
  );
}
