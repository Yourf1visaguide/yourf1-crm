"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { AlertCircle, ArrowLeft, CalendarCheck2, Clock3, Copy, Gauge, PhoneOutgoing, RefreshCw, Timer, UserRoundCheck } from "lucide-react";

import Container from "@/components/resuable-components/container";
import { InitialsAvatar } from "@/components/resuable-components/initials-avatar";
import { StatCard } from "@/components/resuable-components/stat-card";
import { DataTable } from "@/components/table/data-table";
import { type DataTableFeatures } from "@/components/table/data-table-features";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTableSkeleton } from "@/features/users/components/data-table-skelton";
import { Skeleton } from "@/components/ui/skeleton";
import { leadProfileLink } from "@/features/client-profile/links";
import { CALL_OUTCOMES } from "@/features/lead-work/views";
import { formatDateRangeLabel } from "@/lib/date-range";
import { cn } from "@/lib/utils";

import { usePerformanceDetail } from "../api/use-call-performance";
import { formatMinutes, percent } from "../format";
import type { AlertRow, AlertState, CallRow, LeadRef } from "../types";
import { PerformanceCards } from "./performance-cards";
import { ProofButton } from "./proof-button";

type Range = { from: string; to: string };

/**
 * One telecaller's call performance for the selected branch and dates. The telecaller sees their
 * own ("me"); Admin opens it from the team table (with a way back).
 */
export function PerformanceDetailView({ userId, range, backHref }: { userId: string; range: Range; backHref?: string }) {
  const { data, isPending, isError, error, refetch } = usePerformanceDetail(userId, range);
  const [tab, setTab] = React.useState<"alerts" | "calls">("alerts");
  const dateRangeLabel = formatDateRangeLabel(range);

  if (isPending) {
    return (
      <div aria-busy="true" role="region" aria-label="Loading call performance">
        <section className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-48 rounded-md" />)}
        </section>
        <Container>
          <div className="flex items-center gap-4 border-b border-border/60 pb-6">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-12 w-48" />
          </div>
          <div className="grid grid-cols-1 gap-3 py-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-20" />)}
          </div>
          <Skeleton className="mb-4 h-9 w-44" />
          <DataTableSkeleton columns={tab === "alerts" ? alertColumns.length : callColumns.length}
            showTopAction={false} showToolbar={false} firstColumnAvatar={false} lastColumnAction={false} />
        </Container>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border bg-card p-8 text-center">
        <AlertCircle className="size-5 text-destructive" />
        <p className="text-sm font-semibold">Unable to load call performance</p>
        <p className="max-w-sm text-sm text-muted-foreground">{error.message}</p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className="size-4" /> Try again
        </Button>
      </div>
    );
  }

  const { person, totals, alerts, calls, truncated } = data;

  return (
    <div>
      <PerformanceCards totals={totals} dateRangeLabel={dateRangeLabel} />

      <Container>
        {/* Who */}
        <div className="flex flex-col gap-4 border-b border-border/60 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            {backHref && (
              <Button variant="ghost" size="icon" nativeButton={false} render={<Link href={backHref} />} aria-label="Back to all telecallers">
                <ArrowLeft className="size-4" />
              </Button>
            )}
            <InitialsAvatar text={person.name} />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold tracking-tight">{person.name}</h1>
              <p className="text-sm text-muted-foreground">
                {person.username ? `@${person.username}` : "Telecaller"}
                {person.branchName ? ` · ${person.branchName}` : ""} · {dateRangeLabel}
                {!person.isActive && <Badge variant="neutral" className="ml-2">Inactive</Badge>}
              </p>
            </div>
          </div>
        </div>

        {/* Supporting numbers */}
        <div className="grid grid-cols-1 gap-3 py-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <StatCard icon={PhoneOutgoing} label="Reached" value={percent(totals.callsReached, totals.callsMade)} tone="success" hint={`${totals.callsReached} of ${totals.callsMade} calls`} />
          <StatCard icon={Clock3} label="Due calls on time" value={percent(totals.alertsOnTime, totals.alertsDue)} tone="info" hint={`${totals.alertsOnTime} of ${totals.alertsDue}`} />
          <StatCard icon={Timer} label="First call after assigned" value={formatMinutes(totals.avgFirstCallMinutes)} tone="primary" hint="Average" />
          <StatCard icon={Gauge} label="Snoozes" value={totals.snoozes} tone="warning" />
          <StatCard icon={CalendarCheck2} label="Visits booked" value={totals.visitsBooked} tone="neutral" />
          <StatCard icon={UserRoundCheck} label="Sent to counsellor" value={totals.sentToCounsellor} tone="neutral" />
        </div>

        {totals.reusedProofs > 0 && (
          <p className="mb-4 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-sm text-rose-700 dark:text-rose-400">
            <Copy className="size-4" /> {totals.reusedProofs} call screenshot{totals.reusedProofs === 1 ? " was" : "s were"} the exact same image as an earlier one.
          </p>
        )}

        {/* Lists */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-lg border border-border/80 p-0.5 text-sm" role="tablist" aria-label="Details">
            {(
              [
                ["alerts", `Call alerts · ${alerts.length}`],
                ["calls", `Calls · ${calls.length}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cn("rounded-md px-3 py-1.5 font-medium", tab === key ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
          {truncated && <p className="text-xs text-muted-foreground">Showing the latest 200. Narrow the dates to see older ones.</p>}
        </div>

        {tab === "alerts" ? (
          <DataTable columns={alertColumns} data={alerts} emptyMessage="No call alerts in these dates." showSearch={false} showColumns={false} showDeleteAction={false} />
        ) : (
          <DataTable columns={callColumns} data={calls} emptyMessage="No calls in these dates." showSearch={false} showColumns={false} showDeleteAction={false} />
        )}
      </Container>
    </div>
  );
}

// ------------------------------------------------------------------------------------------ columns

function LeadCell({ lead }: { lead: LeadRef }) {
  return (
    <div className="min-w-40">
      <Link href={leadProfileLink(lead.clientId, lead.id)} className="font-medium hover:text-primary hover:underline underline-offset-4">
        {lead.name}
      </Link>
      <p className="font-mono text-[11px] text-muted-foreground">{lead.leadCode}</p>
    </div>
  );
}

function When({ value }: { value: string | null }) {
  if (!value) return <span className="text-sm text-muted-foreground">—</span>;
  return (
    <div className="whitespace-nowrap">
      <p className="text-sm">{format(new Date(value), "d MMM, h:mm a")}</p>
    </div>
  );
}

const KIND_LABEL: Record<AlertRow["kind"], string> = { CALL_BACK: "Call back", CONFIRM_VISIT: "Confirm visit", MISSED_VISIT: "Missed visit" };

const STATE_STYLE: Record<AlertState, { label: string; variant: "success" | "warning" | "danger" | "info" | "neutral" }> = {
  ON_TIME: { label: "On time", variant: "success" },
  LATE: { label: "Done late (sent to Admin)", variant: "warning" },
  MISSED: { label: "Not done (sent to Admin)", variant: "danger" },
  OPEN: { label: "Open", variant: "info" },
  CANCELLED: { label: "Cancelled", variant: "neutral" },
};

const alertHelper = createColumnHelper<DataTableFeatures, AlertRow>();
const alertColumns = alertHelper.columns([
  alertHelper.accessor((row) => row.lead.name, { id: "lead", header: "Lead", cell: ({ row }) => <LeadCell lead={row.original.lead} /> }),
  alertHelper.accessor("kind", { header: "Alert", cell: ({ row }) => <span className="whitespace-nowrap text-sm">{KIND_LABEL[row.original.kind]}</span> }),
  alertHelper.accessor("dueAt", { header: "Due", cell: ({ row }) => <When value={row.original.dueAt} /> }),
  alertHelper.accessor((row) => row.closedAt ?? "", { id: "closedAt", header: "Done", cell: ({ row }) => <When value={row.original.state === "CANCELLED" ? null : row.original.closedAt} /> }),
  alertHelper.accessor("state", {
    header: "Result",
    cell: ({ row }) => {
      const style = STATE_STYLE[row.original.state];
      const late = row.original.lateMinutes;
      return (
        <div className="space-y-1">
          <Badge variant={style.variant} className="whitespace-nowrap">{style.label}</Badge>
          {late !== null && late > 0 && row.original.state !== "CANCELLED" && (
            <p className="text-xs text-muted-foreground">{row.original.state === "OPEN" || row.original.state === "MISSED" ? `${formatMinutes(late)} overdue` : `${formatMinutes(late)} after due`}</p>
          )}
        </div>
      );
    },
  }),
  alertHelper.accessor("snoozeCount", { header: "Snoozes", cell: ({ row }) => <span className="text-sm tabular-nums">{row.original.snoozeCount}</span> }),
  alertHelper.display({
    id: "proof",
    header: "Proof",
    cell: ({ row }) => <ProofButton proof={row.original.proof} leadName={row.original.lead.name} at={row.original.closedAt} />,
  }),
]) as ColumnDef<DataTableFeatures, AlertRow>[];

const outcomeLabel = (value: string) => CALL_OUTCOMES.find((item) => item.value === value)?.label ?? (value === "ANSWERED" ? "Answered" : value.replaceAll("_", " ").toLowerCase());

const callHelper = createColumnHelper<DataTableFeatures, CallRow>();
const callColumns = callHelper.columns([
  callHelper.accessor("at", { header: "Time", cell: ({ row }) => <When value={row.original.at} /> }),
  callHelper.accessor((row) => row.lead.name, { id: "lead", header: "Lead", cell: ({ row }) => <LeadCell lead={row.original.lead} /> }),
  callHelper.accessor("outcome", { header: "Outcome", cell: ({ row }) => <span className="whitespace-nowrap text-sm">{outcomeLabel(row.original.outcome)}</span> }),
  callHelper.accessor((row) => row.note ?? "", {
    id: "note",
    header: "Note",
    cell: ({ row }) => <p className="line-clamp-2 max-w-72 text-sm text-muted-foreground">{row.original.note ?? "—"}</p>,
  }),
  callHelper.accessor("fromAlert", {
    header: "For an alert",
    cell: ({ row }) => (row.original.fromAlert ? <Badge variant="info">Yes</Badge> : <span className="text-sm text-muted-foreground">—</span>),
  }),
  callHelper.display({
    id: "proof",
    header: "Proof",
    cell: ({ row }) => <ProofButton proof={row.original.proof} leadName={row.original.lead.name} at={row.original.at} />,
  }),
]) as ColumnDef<DataTableFeatures, CallRow>[];
