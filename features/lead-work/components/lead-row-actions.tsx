"use client";

import { MoreHorizontal } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePermission } from "@/hooks/use-permission";
import { useConfirmDialogStore } from "@/store/confirm-dialog-store";

import { useLeadAction } from "../api/use-lead-work";
import type { LeadWorkItem } from "../types";
import { CLOSED_LEAD_STATUSES, COUNSELLING_PHASE, TELECALLING_PHASE, type LeadWorkView } from "../views";
import type { ActionKind } from "./lead-action-dialogs";

type Item = { label: string; onSelect: () => void; destructive?: boolean };

/**
 * Row menu: only the actions this person may do on this lead at its current stage.
 * The server checks the same rules again (assignment, branch, stage) on every action.
 */
export function LeadRowActions({ view, lead, onAction }: { view: LeadWorkView; lead: LeadWorkItem; onAction: (kind: ActionKind) => void }) {
  const canUpdate = usePermission("LEAD_UPDATE");
  const canAssign = usePermission("LEAD_ASSIGN");
  const canConvert = usePermission("LEAD_CONVERT");
  const canFile = usePermission("APPLICATION_UPDATE");
  // Only administrators hold SETTINGS_MANAGE (used here as "is an administrator").
  const isAdmin = usePermission("SETTINGS_MANAGE");
  const openConfirm = useConfirmDialogStore((state) => state.openConfirm);
  const action = useLeadAction();

  function confirmStatus(status: "COUNSELLING" | "COLD") {
    openConfirm({
      title: status === "COUNSELLING" ? "Start counselling?" : "Mark as cold?",
      description: `${lead.clientName} (${lead.leadCode}) will move to "${status === "COUNSELLING" ? "Counselling" : "Cold"}".`,
      confirmLabel: status === "COUNSELLING" ? "Start counselling" : "Mark cold",
      onConfirm: async () => {
        await action.mutateAsync({ leadId: lead.id, input: { type: "counselling_status", status }, successMessage: "Status updated" });
      },
    });
  }

  const primary: Item[] = [];
  const assign: Item[] = [];
  const inTelecalling = TELECALLING_PHASE.includes(lead.status);
  const inCounselling = COUNSELLING_PHASE.includes(lead.status);

  // Converted / rejected = closed: no calls, visits or reassignment (Admin may still change the
  // counsellor of a converted lead). The server enforces the same.
  const closed = CLOSED_LEAD_STATUSES.includes(lead.status);
  const canChangeCounsellor = canAssign && (!closed || (isAdmin && lead.status === "CONVERTED"));

  if (view === "telecalling") {
    if (canUpdate && !closed) {
      primary.push({ label: "Log call", onSelect: () => onAction("log_call") });
      if (inTelecalling || lead.openVisit) primary.push({ label: lead.openVisit ? "Visit..." : "Schedule visit", onSelect: () => onAction("visit") });
      if (inTelecalling) primary.push({ label: "Reject", onSelect: () => onAction("reject"), destructive: true });
    }
    if (canAssign && !closed) {
      assign.push({ label: lead.counsellor ? "Change counsellor" : "Assign counsellor", onSelect: () => onAction("assign_counsellor") });
      assign.push({ label: "Change telecaller", onSelect: () => onAction("assign_telecaller") });
    }
  }

  if (view === "counselling") {
    if (canUpdate && (lead.status === "COUNSELORASSIGNED" || lead.status === "COLD")) primary.push({ label: "Start counselling", onSelect: () => confirmStatus("COUNSELLING") });
    if (canUpdate && (lead.status === "COUNSELORASSIGNED" || lead.status === "COUNSELLING")) primary.push({ label: "Mark cold", onSelect: () => confirmStatus("COLD") });
    if (canConvert && inCounselling) primary.push({ label: "Convert", onSelect: () => onAction("convert") });
    if (canUpdate && inCounselling) primary.push({ label: "Reject", onSelect: () => onAction("reject"), destructive: true });
    if (canChangeCounsellor) assign.push({ label: "Change counsellor", onSelect: () => onAction("assign_counsellor") });
  }

  if (view === "filing" && canFile) {
    primary.push({ label: "Update application", onSelect: () => onAction("application_status") });
  }

  if (primary.length === 0 && assign.length === 0) return null;

  return (
    // The row itself is not clickable yet (lead profile comes later); keep clicks local anyway.
    <div onClick={(event) => event.stopPropagation()} className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<button type="button" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" />}
          aria-label={`Actions for ${lead.clientName}`}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {primary.map((item) => (
            <DropdownMenuItem key={item.label} onClick={item.onSelect} className={item.destructive ? "text-destructive focus:text-destructive" : undefined}>
              {item.label}
            </DropdownMenuItem>
          ))}
          {primary.length > 0 && assign.length > 0 && <DropdownMenuSeparator />}
          {assign.map((item) => (
            <DropdownMenuItem key={item.label} onClick={item.onSelect}>
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
