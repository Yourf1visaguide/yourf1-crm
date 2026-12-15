"use client";

import * as React from "react";
import Link from "next/link";
import { format, formatDistanceToNowStrict } from "date-fns";
import { CalendarClock, ChevronRight, Mail, MessageCircle, MoreHorizontal, Phone } from "lucide-react";

import { AssignTeacherDialog } from "@/features/teaching/components/assign-teacher-dialog";
import { UrgentPrepDialog } from "@/features/teaching/components/urgent-prep-dialog";
import { FINISHED_APPLICATION_STATUSES } from "../rules";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { initialsOf } from "@/components/resuable-components/initials-avatar";
import { useLeadAction } from "@/features/lead-work/api/use-lead-work";
import { LeadActionDialogs, type ActionKind, type ActionRequest } from "@/features/lead-work/components/lead-action-dialogs";
import { personHandle } from "@/features/activity/describe";
import { APPLICATION_STATUS_LABEL, TELECALLING_PHASE, leadStatusLabel } from "@/features/lead-work/views";
import type { ApplicationStatus, LeadStatus } from "@/prisma/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { useConfirmDialogStore } from "@/store/confirm-dialog-store";

import type { ProfileResponse } from "../api/use-profile";
import type { ProfileLead, ProfilePerson } from "../types";
import { Eyebrow } from "./field-controls";
import { JourneyBar } from "./journey-bar";
import { NewLeadDialog } from "./new-lead-dialog";

const STATUS_TONE: Record<string, string> = {
  CONVERTED: "bg-emerald-500",
  REJECTED: "bg-rose-500",
  COLD: "bg-slate-400",
  NOT_INTERESTED: "bg-slate-400",
  VISA_STAMPED: "bg-emerald-500",
  DENIED: "bg-rose-500",
  CANCELLED: "bg-slate-400",
};

export function StatusDot({ status }: { status: string }) {
  return <span className={cn("size-1.5 rounded-full", STATUS_TONE[status] ?? "bg-primary")} />;
}

const NEXT_LABEL = { visit: "Visit", follow_up: "Follow-up", callback: "Call back" } as const;

const callbackTime = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * The lead's present situation: once converted, the application's status; while calling, a
 * promised call back ("Call back · 4 Dec, 3:00 pm"); otherwise the lead status.
 */
export function currentStatus(lead: ProfileLead): { key: string; label: string } {
  const app = lead.application?.status as ApplicationStatus | undefined;
  if (lead.status === "CONVERTED" && app) return { key: app, label: `Filing · ${APPLICATION_STATUS_LABEL[app]}` };
  if (lead.callbackAt && TELECALLING_PHASE.includes(lead.status as LeadStatus)) {
    return { key: lead.status, label: `Call back · ${callbackTime.format(new Date(lead.callbackAt))}` };
  }
  return { key: lead.status, label: leadStatusLabel(lead.status) };
}

function Person({ role, person }: { role: string; person: ProfilePerson | null }) {
  return (
    <div className="min-w-0">
      <Eyebrow>{role}</Eyebrow>
      <p className={cn("mt-1 truncate text-sm", !person && "text-muted-foreground/70")} title={person ? `${person.name} · ${person.email}` : undefined}>
        {person ? `@${personHandle(person)}` : "Not assigned"}
      </p>
    </div>
  );
}

type Item = { label: string; onSelect: () => void; destructive?: boolean };

/**
 * Top of the profile: who the client is, where the selected lead stands, who owns it, what is next,
 * and only the actions this person may take (the server checks them again).
 */
export function ProfileHeader({ profile, lead, onSelectLead }: { profile: ProfileResponse; lead: ProfileLead; onSelectLead: (leadId: string) => void }) {
  const [request, setRequest] = React.useState<ActionRequest | null>(null);
  const [assignTeacher, setAssignTeacher] = React.useState(false);
  const [urgentPrep, setUrgentPrep] = React.useState(false);
  const [newLeadOpen, setNewLeadOpen] = React.useState(false);
  const openConfirm = useConfirmDialogStore((state) => state.openConfirm);
  const action = useLeadAction();
  const { rules, client, personal, nextAction, completeness } = profile;

  const open = (kind: ActionKind) =>
    setRequest({
      kind,
      lead: {
        id: lead.id,
        clientName: client.fullName,
        leadCode: lead.leadCode,
        applicationType: (lead.application?.type as "STUDY" | "TOURIST" | undefined) ?? null,
        applicationStatus: (lead.application?.status as never) ?? null,
        telecaller: lead.telecaller ? { id: lead.telecaller.id, name: lead.telecaller.name } : null,
        counsellor: lead.counsellor ? { id: lead.counsellor.id, name: lead.counsellor.name } : null,
      },
    });

  const confirmStatus = (status: "COUNSELLING" | "COLD") =>
    openConfirm({
      title: status === "COUNSELLING" ? "Start counselling?" : "Mark as cold?",
      description: `${client.fullName} (${lead.leadCode}) will move to "${status === "COUNSELLING" ? "Counselling" : "Cold"}".`,
      confirmLabel: status === "COUNSELLING" ? "Start counselling" : "Mark cold",
      onConfirm: async () => {
        await action.mutateAsync({ leadId: lead.id, input: { type: "counselling_status", status }, successMessage: "Status updated" });
      },
    });

  // Primary actions follow the stage; the rest go in the menu.
  const primary: Item[] = [];
  const more: Item[] = [];
  const closed = lead.status === "REJECTED" || lead.status === "CONVERTED";
  if (rules.actions.logCall && !closed) primary.push({ label: "Log call", onSelect: () => open("log_call") });
  if (rules.actions.scheduleVisit && !closed) more.push({ label: "Schedule visit", onSelect: () => open("visit") });
  if (rules.actions.convert) primary.push({ label: "Convert", onSelect: () => open("convert") });
  if (rules.actions.counselling && !closed) {
    if (lead.status === "COUNSELORASSIGNED" || lead.status === "COLD") more.push({ label: "Start counselling", onSelect: () => confirmStatus("COUNSELLING") });
    if (lead.status !== "COLD") more.push({ label: "Mark cold", onSelect: () => confirmStatus("COLD") });
  }
  const teaching = lead.application?.teachingEnrollment;
  if (rules.actions.assignTeacher && lead.application?.type === "STUDY" &&
      !FINISHED_APPLICATION_STATUSES.some((status) => status === lead.application?.status) && !teaching) {
    primary.push({ label: "Assign teacher", onSelect: () => setAssignTeacher(true) });
  }
  // Reception + Admin: change the teacher / start date / course of a running sprint.
  if (rules.actions.changeTeacher && teaching && teaching.status !== "CANCELLED" &&
      !FINISHED_APPLICATION_STATUSES.some((status) => status === lead.application?.status)) {
    more.push({ label: "Change teacher / sprint", onSelect: () => setAssignTeacher(true) });
  }
  // Filing: the language score is the only thing blocking the file → ping the student's teacher.
  if (rules.actions.urgentPrep && teaching && teaching.status !== "CANCELLED" && !FINISHED_APPLICATION_STATUSES.some((status) => status === lead.application?.status)) {
    more.push({ label: "Urgent prep (alert teacher)", onSelect: () => setUrgentPrep(true) });
  }
  if (rules.actions.applicationStatus) primary.push({ label: "Update application", onSelect: () => open("application_status") });
  if (rules.actions.changeCounsellor) {
    more.push({ label: lead.counsellor ? "Change counsellor" : "Assign counsellor", onSelect: () => open("assign_counsellor") });
  }
  if (rules.actions.assign) {
    more.push({ label: lead.telecaller ? "Change telecaller" : "Assign telecaller", onSelect: () => open("assign_telecaller") });
  }
  if ((rules.actions.logCall || rules.actions.counselling) && !closed) more.push({ label: "Reject lead", onSelect: () => open("reject"), destructive: true });
  const canStartNew = rules.actions.startNewLead;
  const previous = profile.leads[0] ?? null;

  const name = client.fullName;
  const status = currentStatus(lead);
  const contact = [
    personal.phone && { icon: Phone, label: personal.phone, href: `tel:${personal.phone.replace(/[^+\d]/g, "")}` },
    personal.whatsappPhone && personal.whatsappPhone !== personal.phone && { icon: MessageCircle, label: personal.whatsappPhone, href: null },
    personal.email && { icon: Mail, label: personal.email, href: `mailto:${personal.email}` },
  ].filter(Boolean) as { icon: typeof Phone; label: string; href: string | null }[];

  return (
    // One card that sits over the page's cover band, like every other page's top card.
    <header className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      <div className="space-y-6 px-5 pb-6 pt-5 sm:px-8 sm:pt-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/clients" className="hover:text-foreground">
          Clients
        </Link>
        <ChevronRight className="size-3" />
        <span className="font-mono text-foreground">{client.clientCode}</span>
      </nav>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-5">
          <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl border border-border/80 bg-muted/40 text-xl font-semibold tracking-tight text-foreground/80">
            {initialsOf(name)}
          </span>
          <div className="min-w-0 space-y-2.5">
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]">{name}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 px-2.5 py-0.5 text-xs font-medium text-foreground">
                <StatusDot status={status.key} />
                {status.label}
              </span>
              <span className="font-mono text-xs">{lead.leadCode}</span>
              {client.branchName && <span>· {client.branchName}</span>}
              <span>· since {format(new Date(client.createdAt), "d MMM yyyy")}</span>
            </div>
            {contact.length > 0 && (
              <div className="flex flex-wrap gap-x-5 gap-y-1 pt-1 text-sm">
                {contact.map(({ icon: Icon, label, href }) => {
                  const inner = (
                    <>
                      <Icon className="size-3.5 text-muted-foreground" />
                      {label}
                    </>
                  );
                  return href ? (
                    <a key={label} href={href} className="inline-flex items-center gap-1.5 hover:text-primary">
                      {inner}
                    </a>
                  ) : (
                    <span key={label} className="inline-flex items-center gap-1.5">
                      {inner}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {(primary.length > 0 || more.length > 0 || canStartNew || (teaching && rules.actions.assignTeacher)) && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {teaching && rules.actions.assignTeacher && <span className="rounded-full border px-3 py-1 text-sm text-muted-foreground">Teacher assigned</span>}
            {primary.map((item, index) => (
              <Button key={item.label} variant={index === 0 ? "default" : "outline"} onClick={item.onSelect}>
                {item.label}
              </Button>
            ))}
            {(more.length > 0 || canStartNew) && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More actions" />}>
                  <MoreHorizontal className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  {more
                    .filter((item) => !item.destructive)
                    .map((item) => (
                      <DropdownMenuItem key={item.label} onClick={item.onSelect}>
                        {item.label}
                      </DropdownMenuItem>
                    ))}
                  {canStartNew && (
                    <>
                      {more.length > 0 && <DropdownMenuSeparator />}
                      <DropdownMenuItem onClick={() => setNewLeadOpen(true)}>Start new lead</DropdownMenuItem>
                    </>
                  )}
                  {more.some((item) => item.destructive) && <DropdownMenuSeparator />}
                  {more
                    .filter((item) => item.destructive)
                    .map((item) => (
                      <DropdownMenuItem key={item.label} onClick={item.onSelect} variant="destructive">
                        {item.label}
                      </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}
      </div>

      {/* Lead switcher: a returning client has several leads, newest first. */}
      {profile.leads.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <Eyebrow className="mr-1">Leads</Eyebrow>
          {profile.leads.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectLead(item.id)}
              aria-pressed={item.id === lead.id}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs transition-colors",
                item.id === lead.id ? "border-foreground/80 bg-foreground text-background" : "border-border/80 text-muted-foreground hover:border-foreground/30 hover:text-foreground",
              )}
            >
              <StatusDot status={item.status} />
              <span className="font-mono">{item.leadCode.slice(-8)}</span>
              <span>{index === 0 ? "Current" : format(new Date(item.createdAt), "MMM yyyy")}</span>
            </button>
          ))}
        </div>
      )}

      </div>

      <div className="border-t border-border/60 px-5 pb-5 pt-6 sm:px-8">
        <JourneyBar lead={lead} />
      </div>
      <div className="grid grid-cols-2 gap-5 border-t border-border/60 bg-muted/30 px-5 py-4 sm:px-8 lg:grid-cols-4">
          <Person role="Telecaller" person={lead.telecaller} />
          <Person role="Counsellor" person={lead.counsellor} />
          <div className="min-w-0">
            <Eyebrow>Next</Eyebrow>
            {nextAction ? (
              <p className={cn("mt-1 flex items-center gap-1.5 truncate text-sm", nextAction.overdue && "text-rose-600 dark:text-rose-400")}>
                <CalendarClock className="size-3.5 shrink-0" />
                {NEXT_LABEL[nextAction.kind]} {nextAction.overdue ? "overdue" : formatDistanceToNowStrict(new Date(nextAction.at), { addSuffix: true })}
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground/70">Nothing scheduled</p>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline justify-between">
              <Eyebrow>Profile</Eyebrow>
              <span className="font-mono text-xs tabular-nums">{completeness.percent}%</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-border" title={completeness.missing.length ? `Missing: ${completeness.missing.join(", ")}` : "Complete"}>
              <div className="h-full rounded-full bg-foreground/80 transition-[width] duration-500" style={{ width: `${completeness.percent}%` }} />
            </div>
            {completeness.missing.length > 0 && <p className="mt-1.5 truncate text-[11px] text-muted-foreground">Missing: {completeness.missing.join(", ")}</p>}
          </div>
      </div>

      {assignTeacher && <AssignTeacherDialog clientId={client.id} leadId={lead.id} onClose={() => setAssignTeacher(false)} />}
      {urgentPrep && <UrgentPrepDialog clientId={client.id} leadId={lead.id} onClose={() => setUrgentPrep(false)} />}
      <LeadActionDialogs request={request} onClose={() => setRequest(null)} />
      {canStartNew && (
        <NewLeadDialog
          clientId={client.id}
          branchId={client.branchId}
          clientName={name}
          previousLeadCode={previous?.leadCode ?? null}
          open={newLeadOpen}
          onOpenChange={setNewLeadOpen}
        />
      )}
    </header>
  );
}
