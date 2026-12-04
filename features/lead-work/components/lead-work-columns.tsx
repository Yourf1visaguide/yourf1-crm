"use client";

import Link from "next/link";
import { ArrowUpDown } from "lucide-react";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { format, isPast } from "date-fns";

import { type DataTableFeatures } from "@/components/table/data-table-features";
import { Badge } from "@/components/ui/badge";
import { enumLabel, statusVariant } from "@/features/clients/components/leads-columns";
import { LeadSourceBadge } from "@/features/clients/components/lead-source-badge";

import type { LeadWorkItem, PersonRef } from "../types";
import { APPLICATION_STATUS_LABEL, CALL_OUTCOMES, leadStatusLabel, type LeadWorkView } from "../views";
import type { ActionKind } from "./lead-action-dialogs";
import { LeadRowActions } from "./lead-row-actions";

const columnHelper = createColumnHelper<DataTableFeatures, LeadWorkItem>();

function SortHeader({ label, column }: { label: string; column: { toggleSorting: (desc?: boolean) => void; getIsSorted: () => false | "asc" | "desc" } }) {
  return (
    <button type="button" className="inline-flex items-center font-medium" onClick={() => column.toggleSorting(column.getIsSorted() !== "desc")}>
      {label} <ArrowUpDown className="ml-2 size-4" />
    </button>
  );
}

function Person({ person, empty = "—" }: { person: PersonRef | null; empty?: string }) {
  return <span className={person ? "whitespace-nowrap text-sm" : "text-sm text-muted-foreground"}>{person?.name ?? empty}</span>;
}

function DateCell({ value }: { value: string }) {
  return (
    <div className="space-y-0.5 whitespace-nowrap">
      <p className="text-sm">{format(new Date(value), "dd MMM yyyy")}</p>
      <p className="text-xs text-muted-foreground">{format(new Date(value), "hh:mm a")}</p>
    </div>
  );
}

const APPLICATION_VARIANT = {
  INTAKE: "info",
  IN_PROGRESS: "warning",
  READY_FOR_SUBMISSION: "warning",
  SUBMITTED: "secondary",
  VISA_STAMPED: "success",
  CANCELLED: "neutral",
  DENIED: "danger",
} as const;

const callLabel = (outcome: string) => CALL_OUTCOMES.find((item) => item.value === outcome)?.label ?? enumLabel(outcome);

/** Columns per section; admins (who see everyone's leads) also get the owner column. */
export function leadWorkColumns(view: LeadWorkView, seesAll: boolean, onAction: (lead: LeadWorkItem, kind: ActionKind) => void) {
  const lead = columnHelper.accessor("clientName", {
    id: "clientName",
    header: ({ column }) => <SortHeader label="Lead" column={column} />,
    cell: ({ row }) => (
      <div className="min-w-42.5 max-w-55">
        <Link href={`/clients/${row.original.clientId}?lead=${row.original.id}`} className="block truncate font-medium text-foreground hover:text-primary hover:underline underline-offset-4">{row.original.clientName}</Link>
        <p className="truncate font-mono text-[11px] text-muted-foreground" title={row.original.leadCode}>{row.original.leadCode}</p>
      </div>
    ),
  });
  const phone = columnHelper.accessor("phone", {
    header: "Phone",
    enableSorting: false,
    cell: ({ row }) => <span className="whitespace-nowrap text-sm">{row.original.phone || "—"}</span>,
  });
  const interest = columnHelper.accessor("applicationType", {
    header: "Interest",
    enableSorting: false,
    cell: ({ row }) => <span className="whitespace-nowrap text-sm">{row.original.applicationType === "STUDY" ? "Study abroad" : row.original.applicationType === "TOURIST" ? "Tourist visa" : "—"}</span>,
  });
  const status = columnHelper.accessor("status", {
    header: ({ column }) => <SortHeader label="Status" column={column} />,
    cell: ({ row }) => <Badge variant={statusVariant(row.original.status)}>{leadStatusLabel(row.original.status)}</Badge>,
  });
  const telecaller = columnHelper.accessor((row) => row.telecaller?.name ?? "", {
    id: "telecaller",
    header: "Telecaller",
    enableSorting: false,
    cell: ({ row }) => <Person person={row.original.telecaller} />,
  });
  const counsellor = columnHelper.accessor((row) => row.counsellor?.name ?? "", {
    id: "counsellor",
    header: "Counsellor",
    enableSorting: false,
    cell: ({ row }) => <Person person={row.original.counsellor} empty="Not yet" />,
  });
  const source = columnHelper.accessor("source", {
    header: ({ column }) => <SortHeader label="Source" column={column} />,
    cell: ({ row }) => <LeadSourceBadge source={row.original.source} />,
  });
  const created = columnHelper.accessor("createdAt", {
    header: ({ column }) => <SortHeader label="Created" column={column} />,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  });
  const lastCall = columnHelper.accessor((row) => row.lastCall?.at ?? "", {
    id: "lastCall",
    header: "Last call",
    enableSorting: false,
    cell: ({ row }) => {
      const callback = row.original.callbackAt;
      // A promised call back is what matters next: shown in place of the last call's time.
      if (callback) {
        const overdue = isPast(new Date(callback));
        return (
          <div className="space-y-0.5 whitespace-nowrap">
            <p className="text-sm">Call back</p>
            <p className={overdue ? "text-xs font-medium text-red-600 dark:text-red-400" : "text-xs text-muted-foreground"}>
              {overdue ? "Overdue · " : ""}
              {format(new Date(callback), "dd MMM, hh:mm a")}
            </p>
          </div>
        );
      }
      return row.original.lastCall ? (
        <div className="space-y-0.5 whitespace-nowrap">
          <p className="text-sm">{callLabel(row.original.lastCall.outcome)}</p>
          <p className="text-xs text-muted-foreground">{format(new Date(row.original.lastCall.at), "dd MMM, hh:mm a")}</p>
        </div>
      ) : (
        <span className="text-sm text-muted-foreground">No calls yet</span>
      );
    },
  });
  const visit = columnHelper.accessor((row) => row.openVisit?.promisedAt ?? "", {
    id: "visit",
    header: "Visit",
    enableSorting: false,
    cell: ({ row }) => {
      const value = row.original.openVisit;
      if (!value) return <span className="text-sm text-muted-foreground">—</span>;
      const overdue = isPast(new Date(value.promisedAt));
      return (
        <div className="space-y-0.5 whitespace-nowrap">
          <p className={overdue ? "text-sm font-medium text-red-600 dark:text-red-400" : "text-sm"}>{format(new Date(value.promisedAt), "dd MMM, hh:mm a")}</p>
          <p className="text-xs text-muted-foreground">{enumLabel(value.status)}</p>
        </div>
      );
    },
  });
  const application = columnHelper.accessor("applicationStatus", {
    header: "Application",
    enableSorting: false,
    cell: ({ row }) => {
      const value = row.original.applicationStatus;
      return value ? <Badge variant={APPLICATION_VARIANT[value]}>{APPLICATION_STATUS_LABEL[value]}</Badge> : <span className="text-sm text-muted-foreground">Not started</span>;
    },
  });
  const converted = columnHelper.accessor((row) => row.convertedAt ?? "", {
    id: "convertedAt",
    header: "Converted",
    enableSorting: false,
    cell: ({ row }) => (row.original.convertedAt ? <DateCell value={row.original.convertedAt} /> : <span className="text-sm text-muted-foreground">—</span>),
  });
  const actions = columnHelper.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => <LeadRowActions view={view} lead={row.original} onAction={(kind) => onAction(row.original, kind)} />,
  });

  const columns =
    view === "telecalling"
      ? [lead, phone, status, lastCall, visit, ...(seesAll ? [telecaller] : []), counsellor, source, created, actions]
      : view === "counselling"
        ? [lead, phone, interest, status, ...(seesAll ? [counsellor] : []), telecaller, source, created, actions]
        : [lead, phone, interest, application, counsellor, converted, actions];

  return columns as ColumnDef<DataTableFeatures, LeadWorkItem>[];
}
