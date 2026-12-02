"use client";

import * as React from "react";
import { format, isToday, isYesterday } from "date-fns";
import { ArrowRightLeft, BadgeCheck, CalendarDays, FileText, Loader2, MessageSquareText, PencilLine, Phone, Sparkles, UserRound, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import { useTimeline } from "../api/use-profile";
import type { TimelineEvent, TimelineKind } from "../server/profile-timeline";
import { Eyebrow } from "./field-controls";

const KIND: Record<TimelineKind, { icon: LucideIcon; label: string }> = {
  lead: { icon: Sparkles, label: "Lead" },
  status: { icon: ArrowRightLeft, label: "Status" },
  call: { icon: Phone, label: "Calls" },
  visit: { icon: CalendarDays, label: "Visits" },
  assignment: { icon: UserRound, label: "Assignments" },
  registration: { icon: BadgeCheck, label: "Conversion" },
  application: { icon: FileText, label: "Application" },
  profile: { icon: PencilLine, label: "Profile edits" },
  note: { icon: MessageSquareText, label: "Notes" },
};

function dayLabel(iso: string) {
  const date = new Date(iso);
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  return format(date, "EEEE, d MMMM yyyy");
}

/** The client's story, newest first, read like a document: day headings, one quiet line per event. */
export function TimelinePanel({ clientId, leadId, leadCount }: { clientId: string; leadId: string; leadCount: number }) {
  const [scope, setScope] = React.useState<"lead" | "all">("lead");
  const [kind, setKind] = React.useState<TimelineKind | null>(null);
  const timeline = useTimeline(clientId, scope === "lead" ? leadId : null, true);
  const events = (timeline.data ?? []).filter((event) => !kind || event.kind === kind);
  const kinds = [...new Set((timeline.data ?? []).map((event) => event.kind))];

  const days: { label: string; events: TimelineEvent[] }[] = [];
  for (const event of events) {
    const label = dayLabel(event.at);
    const day = days.at(-1);
    if (day?.label === label) day.events.push(event);
    else days.push({ label, events: [event] });
  }

  const chip = (active: boolean) =>
    cn("rounded-full border px-3 py-1 text-xs transition-colors", active ? "border-foreground/80 bg-foreground text-background" : "border-border/80 text-muted-foreground hover:text-foreground");

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(kind === null)} onClick={() => setKind(null)}>
            Everything
          </button>
          {kinds.map((item) => (
            <button key={item} type="button" className={chip(kind === item)} onClick={() => setKind(kind === item ? null : item)}>
              {KIND[item].label}
            </button>
          ))}
        </div>
        {leadCount > 1 && (
          <div className="inline-flex rounded-full border border-border/80 p-0.5 text-xs">
            {(["lead", "all"] as const).map((value) => (
              <button key={value} type="button" onClick={() => setScope(value)} className={cn("rounded-full px-3 py-1", scope === value ? "bg-foreground text-background" : "text-muted-foreground")}>
                {value === "lead" ? "This lead" : "All leads"}
              </button>
            ))}
          </div>
        )}
      </div>

      {timeline.isPending ? (
        <div className="flex justify-center py-10 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : timeline.isError ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{timeline.error.message}</p>
      ) : days.length === 0 ? (
        <p className="rounded-2xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">Nothing here yet.</p>
      ) : (
        days.map((day) => (
          <section key={day.label}>
            <Eyebrow className="mb-3">{day.label}</Eyebrow>
            <ol className="relative space-y-0 border-l border-border/80 pl-6">
              {day.events.map((event) => {
                const Icon = KIND[event.kind].icon;
                return (
                  <li key={event.id} className="relative pb-5 last:pb-0">
                    <span className="absolute -left-[33px] top-0.5 flex size-[18px] items-center justify-center rounded-full border border-border/80 bg-background text-muted-foreground">
                      <Icon className="size-2.5" strokeWidth={2} />
                    </span>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                      <p className="text-sm font-medium">{event.title}</p>
                      <time className="font-mono text-[11px] tabular-nums text-muted-foreground" dateTime={event.at}>
                        {format(new Date(event.at), "h:mm a")}
                      </time>
                    </div>
                    {event.detail && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-muted-foreground">{event.detail}</p>}
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {event.actor ? `@${event.actor}` : "System"}
                      {scope === "all" && event.leadCode && <span className="font-mono"> · {event.leadCode.slice(-8)}</span>}
                    </p>
                  </li>
                );
              })}
            </ol>
          </section>
        ))
      )}
    </div>
  );
}
