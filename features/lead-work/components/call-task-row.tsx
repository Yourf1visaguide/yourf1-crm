"use client";

import Link from "next/link";
import { format } from "date-fns";
import { AlarmClock, CalendarCheck2, CalendarX2, Phone, PhoneCall } from "lucide-react";

import { Button } from "@/components/ui/button";
import { leadProfileLink } from "@/features/client-profile/links";
import { cn } from "@/lib/utils";

import { isDueNow, useSnoozeCallTask } from "../api/use-call-tasks";
import type { MyCallTask } from "../types";
import type { ActionRequest } from "./lead-action-dialogs";

/** "due in 20 min" / "overdue 1 h 5 min" from the local clock. */
export function dueText(dueAt: string, now: number) {
  const minutes = Math.round((new Date(dueAt).getTime() - now) / 60_000);
  const span = (value: number) => (value >= 60 ? `${Math.floor(value / 60)} h${value % 60 ? ` ${value % 60} min` : ""}` : `${value} min`);
  if (minutes > 0) return `due in ${span(minutes)}`;
  if (minutes === 0) return "due now";
  return `overdue ${span(-minutes)}`;
}

export function callTaskKind(task: MyCallTask) {
  if (task.type === "VISIT_CONFIRMATION") return { label: "Confirm visit", icon: CalendarCheck2 };
  if (task.missedVisit) return { label: "Visit missed", icon: CalendarX2 };
  return { label: "Call back", icon: PhoneCall };
}

/** What "log it" opens: the visit dialog for visit calls, the call dialog for call backs. */
export function callTaskRequests(task: MyCallTask): { primary: ActionRequest; secondary: ActionRequest | null } {
  const lead = { id: task.lead.id, clientName: task.lead.clientName, leadCode: task.lead.leadCode, openVisit: task.visit };
  // taskId: the dialog clears this alert and asks for the call-log screenshot.
  if (task.type === "VISIT_CONFIRMATION") return { primary: { kind: "visit", lead, taskId: task.id }, secondary: null };
  return { primary: { kind: "log_call", lead, taskId: task.id }, secondary: task.missedVisit ? { kind: "visit", lead, taskId: task.id } : null };
}

/**
 * One call to make: who, why, when, and the only ways to clear it (log the call, or a limited
 * snooze). Shared by the due-call bar and the Telecalling "Due now" list.
 */
export function CallTaskRow({
  task,
  now,
  onAction,
  compact = false,
}: {
  task: MyCallTask;
  now: number;
  onAction: (request: ActionRequest) => void;
  compact?: boolean;
}) {
  const snooze = useSnoozeCallTask();
  const due = isDueNow(task, now);
  const overdue = new Date(task.dueAt).getTime() < now - 60_000;
  const snoozesLeft = Math.max(0, task.maxSnoozes - task.snoozeCount);
  const snoozeMinutes = task.snoozeMinutes;
  const { label, icon: Icon } = callTaskKind(task);
  const { primary, secondary } = callTaskRequests(task);
  const visitAt = task.visit ? format(new Date(task.visit.promisedAt), "d MMM, h:mm a") : null;

  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", !compact && "py-3")}>
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={cn(
            "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border",
            due && overdue ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400" : due ? "border-primary/30 bg-primary/10 text-primary" : "border-border/80 text-muted-foreground",
          )}
        >
          <Icon className="size-4" strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm">
            <span className="font-medium">{label}</span>
            <span className="text-muted-foreground"> · </span>
            <Link href={leadProfileLink(task.lead.clientId, task.lead.id)} className="font-medium hover:text-primary hover:underline underline-offset-4">
              {task.lead.clientName}
            </Link>
            <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">{task.lead.leadCode}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            <span className={cn(due && overdue && "font-medium text-rose-600 dark:text-rose-400")}>
              {format(new Date(task.dueAt), "h:mm a")} · {dueText(task.dueAt, now)}
            </span>
            {visitAt && <> · visit {visitAt}</>}
            {task.snoozedUntil && !due && <> · snoozed</>}
          </p>
          {task.note && !compact && <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{task.note}</p>}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 pl-12 sm:pl-0">
        {task.lead.phone && (
          // A link styled as a button: tell Base UI it is not a native <button>.
          <Button size="sm" variant="outline" nativeButton={false} render={<a href={`tel:${task.lead.phone.replace(/[^+\d]/g, "")}`} />}>
            <Phone className="size-3.5" /> Call
          </Button>
        )}
        <Button size="sm" onClick={() => onAction(primary)}>
          {task.type === "VISIT_CONFIRMATION" ? "Update visit" : "Log call"}
        </Button>
        {secondary && (
          <Button size="sm" variant="outline" onClick={() => onAction(secondary)}>
            Reschedule
          </Button>
        )}
        {due && snoozesLeft > 0 && (
          <Button size="sm" variant="ghost" disabled={snooze.isPending} onClick={() => snooze.mutate(task.id)} title={`${snoozesLeft} snooze${snoozesLeft === 1 ? "" : "s"} left`}>
            <AlarmClock className="size-3.5" /> {snoozeMinutes} min
          </Button>
        )}
      </div>
    </div>
  );
}
