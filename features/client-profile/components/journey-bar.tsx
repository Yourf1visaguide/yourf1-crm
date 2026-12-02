"use client";

import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

import type { ProfileLead } from "../types";

/**
 * Where the selected lead is on the client's journey:
 * Enquiry → Telecalling → Counselling → Converted → Filing → Decision.
 * A closed lead (rejected / cold) shows where it stopped.
 */
const STAGES = ["Enquiry", "Telecalling", "Counselling", "Converted", "Filing", "Decision"] as const;

const TELECALLING = ["TELECALLERASSIGNED", "NOT_PICKED", "INTERESTED", "JUST_INFO", "NOT_INTERESTED"];
const COUNSELLING = ["COUNSELORASSIGNED", "COUNSELLING"];
const FILING = ["IN_PROGRESS", "READY_FOR_SUBMISSION", "SUBMITTED"];
const DECIDED = ["VISA_STAMPED", "DENIED", "CANCELLED"];

export function journeyStage(lead: ProfileLead): { index: number; closed: string | null } {
  const app = lead.application?.status ?? null;
  if (lead.status === "CONVERTED") {
    if (app && DECIDED.includes(app)) return { index: 5, closed: null };
    if (app && FILING.includes(app)) return { index: 4, closed: null };
    return { index: 3, closed: null };
  }
  if (lead.status === "REJECTED" || lead.status === "COLD") {
    // Stopped after counselling started, or during calling.
    const index = lead.counsellor ? 2 : lead.telecaller ? 1 : 0;
    return { index, closed: lead.status === "REJECTED" ? "Rejected" : "Cold" };
  }
  if (COUNSELLING.includes(lead.status)) return { index: 2, closed: null };
  if (TELECALLING.includes(lead.status)) return { index: 1, closed: null };
  return { index: 0, closed: null };
}

export function JourneyBar({ lead }: { lead: ProfileLead }) {
  const { index, closed } = journeyStage(lead);
  const decision = lead.application?.status && DECIDED.includes(lead.application.status) ? lead.application.status : null;

  return (
    <ol className="grid grid-cols-3 gap-y-4 sm:grid-cols-6" aria-label="Client journey">
      {STAGES.map((stage, position) => {
        const done = position < index || (position === index && position === 5);
        const current = position === index && !done;
        const label = position === 5 && decision ? (decision === "VISA_STAMPED" ? "Visa stamped" : decision === "DENIED" ? "Denied" : "Cancelled") : stage;
        return (
          <li key={stage} className="relative min-w-0 pr-3">
            <div className={cn("h-[3px] rounded-full", done ? "bg-primary" : current ? (closed ? "bg-muted-foreground/40" : "bg-primary/40") : "bg-border")} />
            <div className="mt-2.5 flex items-center gap-1.5">
              {done ? (
                <Check className="size-3.5 text-primary" strokeWidth={2.5} />
              ) : (
                <span className={cn("size-1.5 rounded-full", current ? (closed ? "bg-muted-foreground" : "bg-primary") : "bg-border")} />
              )}
              <span className={cn("truncate text-xs", done || current ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</span>
            </div>
            {current && closed && <p className="mt-0.5 text-[11px] text-muted-foreground">Closed · {closed}</p>}
          </li>
        );
      })}
    </ol>
  );
}
