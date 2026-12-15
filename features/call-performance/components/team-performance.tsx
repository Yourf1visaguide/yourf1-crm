"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createColumnHelper, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { AlertCircle, ArrowUpDown, RefreshCw } from "lucide-react";

import Container from "@/components/resuable-components/container";
import { InitialsAvatar } from "@/components/resuable-components/initials-avatar";
import { DataTable } from "@/components/table/data-table";
import { type DataTableFeatures } from "@/components/table/data-table-features";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTableSkeleton } from "@/features/users/components/data-table-skelton";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateRangeLabel } from "@/lib/date-range";

import { useTeamPerformance } from "../api/use-call-performance";
import { formatMinutes, percent } from "../format";
import type { PerformanceTotals, TeamRow } from "../types";
import { PerformanceCards } from "./performance-cards";

type Range = { from: string; to: string };

/** Sum of every telecaller's numbers (team cards); the average first-call time is weighted by leads. */
function teamTotals(rows: TeamRow[]): PerformanceTotals {
  const sum = (field: Exclude<keyof PerformanceTotals, "avgFirstCallMinutes">) => rows.reduce((total, row) => total + row.totals[field], 0);
  const timed = rows.filter((row) => row.totals.avgFirstCallMinutes !== null);
  const weight = timed.reduce((total, row) => total + Math.max(1, row.totals.leadsAssigned - row.totals.leadsNotCalled), 0);
  return {
    leadsAssigned: sum("leadsAssigned"),
    leadsStillWithThem: sum("leadsStillWithThem"),
    leadsNotCalled: sum("leadsNotCalled"),
    avgFirstCallMinutes: weight
      ? Math.round(timed.reduce((total, row) => total + (row.totals.avgFirstCallMinutes ?? 0) * Math.max(1, row.totals.leadsAssigned - row.totals.leadsNotCalled), 0) / weight)
      : null,
    callsMade: sum("callsMade"),
    callsReached: sum("callsReached"),
    callsNotPicked: sum("callsNotPicked"),
    reusedProofs: sum("reusedProofs"),
    alertsDue: sum("alertsDue"),
    alertsOnTime: sum("alertsOnTime"),
    alertsEscalated: sum("alertsEscalated"),
    snoozes: sum("snoozes"),
    visitsBooked: sum("visitsBooked"),
    sentToCounsellor: sum("sentToCounsellor"),
  };
}

/** Admin: team totals, then one row per telecaller (click a row for their page). */
export function TeamPerformance({ range }: { range: Range }) {
  const router = useRouter();
  const params = useSearchParams();
  const { data, isPending, isError, error, refetch, isFetching } = useTeamPerformance(range);
  // Most alerts sent to Admin first: who needs attention.
  const [sorting, setSorting] = React.useState<SortingState>([{ id: "alertsEscalated", desc: true }]);

  if (isPending) {
    return (
      <div aria-busy="true" role="region" aria-label="Loading call performance">
        <section className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-48 rounded-md" />)}
        </section>
        <Container>
          <div className="mb-6 space-y-1">
            <Skeleton className="h-8 w-52" />
            <Skeleton className="h-5 w-full max-w-lg" />
          </div>
          <div className="mb-6 flex justify-end"><Skeleton className="h-9 w-24" /></div>
          <DataTableSkeleton columns={teamColumns.length} showTopAction={false} showToolbar={false} lastColumnAction={false} />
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

  // Keep the selected dates when opening a telecaller.
  const query = params.toString();
  const open = (row: TeamRow) => router.push(`/call-performance/${row.userId}${query ? `?${query}` : ""}`);

  return (
    <div>
      <PerformanceCards totals={teamTotals(data)} dateRangeLabel={formatDateRangeLabel(range)} />
      <Container>
        <div className="mb-6 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Call performance</h1>
          <p className="text-sm text-muted-foreground">Every telecaller of the selected branch, for the selected dates. Click a row to see their calls and alerts.</p>
        </div>
        <DataTable
          columns={teamColumns}
          data={data}
          onRowClick={open}
          sorting={sorting}
          onSortingChange={(updater) => setSorting((previous) => (updater instanceof Function ? updater(previous) : updater))}
          isFetching={isFetching}
          emptyMessage="No telecallers in this branch."
          showSearch={false}
          showColumns
          showDeleteAction={false}
        />
      </Container>
    </div>
  );
}

function Sort({ label, column }: { label: string; column: { toggleSorting: (desc?: boolean) => void; getIsSorted: () => false | "asc" | "desc" } }) {
  return (
    <button type="button" className="inline-flex items-center whitespace-nowrap font-medium" onClick={() => column.toggleSorting(column.getIsSorted() !== "desc")}>
      {label} <ArrowUpDown className="ml-1.5 size-3.5" />
    </button>
  );
}

const helper = createColumnHelper<DataTableFeatures, TeamRow>();
const num = (value: number) => <span className="text-sm tabular-nums">{value.toLocaleString()}</span>;

const teamColumns = helper.columns([
  helper.accessor("name", {
    header: ({ column }) => <Sort label="Telecaller" column={column} />,
    cell: ({ row }) => (
      <div className="flex min-w-48 items-center gap-3">
        <InitialsAvatar text={row.original.name} size="sm" />
        <div className="min-w-0">
          <p className="truncate font-medium">
            {row.original.name}
            {!row.original.isActive && <Badge variant="neutral" className="ml-2">Inactive</Badge>}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {row.original.username ? `@${row.original.username}` : ""}
            {row.original.branchName ? ` · ${row.original.branchName}` : ""}
          </p>
        </div>
      </div>
    ),
  }),
  helper.accessor((row) => row.totals.leadsAssigned, { id: "leadsAssigned", header: ({ column }) => <Sort label="Leads" column={column} />, cell: ({ getValue }) => num(getValue()) }),
  helper.accessor((row) => row.totals.callsMade, { id: "callsMade", header: ({ column }) => <Sort label="Calls" column={column} />, cell: ({ getValue }) => num(getValue()) }),
  helper.accessor((row) => (row.totals.callsMade ? row.totals.callsReached / row.totals.callsMade : -1), {
    id: "reached",
    header: ({ column }) => <Sort label="Reached" column={column} />,
    cell: ({ row }) => <span className="text-sm tabular-nums">{percent(row.original.totals.callsReached, row.original.totals.callsMade)}</span>,
  }),
  helper.accessor((row) => row.totals.avgFirstCallMinutes ?? Number.MAX_SAFE_INTEGER, {
    id: "firstCall",
    header: ({ column }) => <Sort label="First call" column={column} />,
    cell: ({ row }) => (
      <div className="whitespace-nowrap text-sm">
        {formatMinutes(row.original.totals.avgFirstCallMinutes)}
        {row.original.totals.leadsNotCalled > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{row.original.totals.leadsNotCalled} not called</p>}
      </div>
    ),
  }),
  helper.accessor((row) => (row.totals.alertsDue ? row.totals.alertsOnTime / row.totals.alertsDue : -1), {
    id: "onTime",
    header: ({ column }) => <Sort label="Due calls on time" column={column} />,
    cell: ({ row }) => <span className="text-sm tabular-nums">{percent(row.original.totals.alertsOnTime, row.original.totals.alertsDue)}</span>,
  }),
  helper.accessor((row) => row.totals.alertsEscalated, {
    id: "alertsEscalated",
    header: ({ column }) => <Sort label="Alerts to Admin" column={column} />,
    cell: ({ getValue }) => (getValue() > 0 ? <Badge variant="danger">{getValue()}</Badge> : <span className="text-sm text-muted-foreground">0</span>),
  }),
  helper.accessor((row) => row.totals.visitsBooked, { id: "visitsBooked", header: ({ column }) => <Sort label="Visits" column={column} />, cell: ({ getValue }) => num(getValue()) }),
  helper.accessor((row) => row.totals.sentToCounsellor, { id: "sentToCounsellor", header: ({ column }) => <Sort label="To counsellor" column={column} />, cell: ({ getValue }) => num(getValue()) }),
  helper.accessor((row) => row.totals.reusedProofs, {
    id: "reusedProofs",
    header: ({ column }) => <Sort label="Reused screenshots" column={column} />,
    cell: ({ getValue }) => (getValue() > 0 ? <Badge variant="danger">{getValue()}</Badge> : <span className="text-sm text-muted-foreground">0</span>),
  }),
]) as ColumnDef<DataTableFeatures, TeamRow>[];
