"use client";

import * as React from "react";
import { MoreHorizontal } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePermission } from "@/hooks/use-permission";
import type { LeadListItem } from "@/features/clients/schemas/lead-list-schema";

import { LeadActionDialogs, type ActionRequest } from "./lead-action-dialogs";

/**
 * Clients row menu (Admin + Reception, LEAD_ASSIGN): when the student visits, Reception assigns
 * the counsellor here; the telecaller can be changed too. Converted / rejected leads are final.
 */
export function ClientAssignActions({ lead }: { lead: LeadListItem }) {
  const canAssign = usePermission("LEAD_ASSIGN");
  const [request, setRequest] = React.useState<ActionRequest | null>(null);
  // Closed (converted / rejected) leads keep their people; a returning client gets a new lead.
  if (!canAssign || lead.status === "CONVERTED" || lead.status === "REJECTED") return null;

  const base = {
    id: lead.id,
    clientName: lead.clientName,
    leadCode: lead.leadCode,
    // The list shows the latest active assignment only; the server checks the real current one.
    telecaller: lead.assignmentType === "TELECALLING" ? lead.assignedTo : null,
    counsellor: lead.assignmentType === "COUNSELLING" ? lead.assignedTo : null,
  };

  return (
    <div onClick={(event) => event.stopPropagation()} className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<button type="button" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" />}
          aria-label={`Actions for ${lead.clientName}`}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => setRequest({ kind: "assign_counsellor", lead: base })}>
            {lead.assignmentType === "COUNSELLING" ? "Change counsellor" : "Assign counsellor"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setRequest({ kind: "assign_telecaller", lead: base })}>
            {lead.assignmentType === "TELECALLING" ? "Change telecaller" : "Assign telecaller"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LeadActionDialogs request={request} onClose={() => setRequest(null)} />
    </div>
  );
}
