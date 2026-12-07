"use client";

import * as React from "react";
import type { PaginationState, SortingState } from "@tanstack/react-table";
import { AlertCircle, RefreshCw, X } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/table/data-table";
import { DataTableSkeleton } from "@/features/users/components/data-table-skelton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApplicationType, Country, LeadAssignmentType, LeadStatus } from "@/prisma/generated/prisma/enums";

import { useLeadSheet } from "../store/use-lead-sheet";
import { useBranchWriteGuard } from "@/hooks/use-branch-write-guard";
import { Can } from "@/components/auth/can";
import { useLeads } from "../api/use-leads";
import { leadsColumns } from "./leads-columns";
import CountTab from "./count-tab";

type AssignmentScope = "ALL" | "ASSIGNED" | "UNASSIGNED";
// "NO_COUNSELLOR" = leads with no counsellor yet (same rule as the "Counsellor unassigned" card).
type StatusFilter = "ALL" | "NO_COUNSELLOR" | LeadStatus;
type LeadSortBy =
  | "status"
  | "clientName"
  | "phone"
  | "source"
  | "createdAt";

const statusOptions: Array<{ value: LeadStatus; label: string }> = [
  // "New" is replaced by the "Counsellor unassigned" tab (manual leads are never New).
  { value: LeadStatus.TELECALLERASSIGNED, label: "Telecaller" },
  // { value: LeadStatus.NOT_PICKED, label: "Not Picked" },
  // { value: LeadStatus.NOT_INTERESTED, label: "Not Interested" },
  // { value: LeadStatus.INTERESTED, label: "Interested" },
  // { value: LeadStatus.JUST_INFO, label: "Just Info" },
  { value: LeadStatus.COUNSELORASSIGNED, label: "Counsellor" },
  // { value: LeadStatus.COUNSELLING, label: "Counselling" },
  { value: LeadStatus.COLD, label: "Cold" },
  { value: LeadStatus.CONVERTED, label: "Converted" },
  { value: LeadStatus.REJECTED, label: "Rejected" },
];

function enumLabel(value: string) {
  return value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function LeadsTable({ from, to }: { from: string; to: string }) {
  const onOpen = useLeadSheet((state) => state.onOpen);
  const { guard } = useBranchWriteGuard();
  const [pagination, setPagination] = React.useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = React.useState<SortingState>([{ id: "createdAt", desc: true }]);
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [status, setStatus] = React.useState<StatusFilter>("ALL");
  const [assignmentScope] = React.useState<AssignmentScope>("ALL");
  const [assignmentType, setAssignmentType] = React.useState<"ALL" | LeadAssignmentType>("ALL");
  const [applicationType, setApplicationType] = React.useState<"ALL" | ApplicationType>("ALL");
  const [preferredCountry, setPreferredCountry] = React.useState<"ALL" | Country>("ALL");

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Any filter change goes back to page 1 (reset during render, not in an effect).
  const filterKey = [from, to, status, assignmentScope, assignmentType, applicationType, preferredCountry, debouncedSearch].join("|");
  const [lastFilterKey, setLastFilterKey] = React.useState(filterKey);
  if (lastFilterKey !== filterKey) {
    setLastFilterKey(filterKey);
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  }

const sort = sorting[0];

const allowedSortFields = [
  "status",
  "clientName",
  "phone",
  "source",
  "createdAt",
] as const satisfies readonly LeadSortBy[];

const sortBy: LeadSortBy = allowedSortFields.includes(
  sort?.id as LeadSortBy,
)
  ? (sort!.id as LeadSortBy)
  : "createdAt";

const sortOrder = sort?.desc ? "desc" : "asc";
  const router = useRouter();
  const { data, isPending, isFetching, isError, refetch } = useLeads({
    from,
    to,
    pageIndex: pagination.pageIndex,
    pageSize: pagination.pageSize,
    search: debouncedSearch,
    status: status === "ALL" || status === "NO_COUNSELLOR" ? undefined : status,
    noCounsellor: status === "NO_COUNSELLOR",
    assignmentType: assignmentType === "ALL" ? undefined : assignmentType,
    applicationType: applicationType === "ALL" ? undefined : applicationType,
    preferredCountry: preferredCountry === "ALL" ? undefined : preferredCountry,
    assignmentScope,
    sortBy,
    sortOrder,
  });

  const hasFilters = assignmentType !== "ALL" || applicationType !== "ALL" || preferredCountry !== "ALL";
  function clearFilters() {
    setAssignmentType("ALL");
    setApplicationType("ALL");
    setPreferredCountry("ALL");
  }

  if (isPending) return <DataTableSkeleton columns={8} />;

  if (isError) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-xl border bg-card">
        <div className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-destructive/10">
            <AlertCircle className="size-5 text-destructive" />
          </div>
          <h3 className="text-sm font-semibold text-foreground">Unable to load leads</h3>
          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">We couldn&apos;t retrieve the leads. Please try again.</p>
          <Button variant="outline" size="sm" className="mt-5" onClick={() => refetch()}>
            <RefreshCw className="mr-2 size-4" /> Try again
          </Button>
        </div>
      </div>
    );
  }

  const counts = data?.counts;

  return (
    <div>
      <div className="my-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Leads</h1>
          <p className="text-sm text-muted-foreground">Manage leads, assignments, and follow-ups.</p>
        </div>
        {/* Manual lead entry: Admin + Reception (LEAD_CREATE). */}
        <Can anyOf="LEAD_CREATE">
          <Button size="default" onClick={() => guard(() => onOpen("new"))} className="w-full sm:w-auto">Add Lead</Button>
        </Can>
      </div>

      <div className="mb-5 space-y-2">
        <div className="hidden overflow-x-auto lg:block">
          <div className="inline-flex min-w-full items-center gap-1 rounded-xl p-1">
            <CountTab active={status === "ALL"} label="All" count={counts?.all ?? 0} onClick={() => setStatus("ALL")} />
            <CountTab active={status === "NO_COUNSELLOR"} label="Counsellor unassigned" count={counts?.noCounsellor ?? 0} onClick={() => setStatus("NO_COUNSELLOR")} />
            {statusOptions.map((option) => (
              <CountTab
                key={option.value}
                active={status === option.value}
                label={option.label}
                count={counts?.status[option.value] ?? 0}
                onClick={() => setStatus(option.value)}
              />
            ))}
          </div>
        </div>
        <div className="grid gap-2 lg:hidden">
          <Select
            value={status}
            items={[{ value: "ALL", label: "All statuses" }, { value: "NO_COUNSELLOR", label: "Counsellor unassigned" }, ...statusOptions]}
            onValueChange={(value) => setStatus(value as StatusFilter)}
          >
            <SelectTrigger className="w-full"><SelectValue placeholder="Lead status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses · {counts?.all ?? 0}</SelectItem>
              <SelectItem value="NO_COUNSELLOR">Counsellor unassigned · {counts?.noCounsellor ?? 0}</SelectItem>
              {statusOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label} · {counts?.status[option.value] ?? 0}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="mb-5 flex flex-col justify-end gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {hasFilters && (
          <Button type="button" variant="ghost" onClick={clearFilters} className="w-full sm:w-auto">
            <X className="mr-2 size-4" /> Clear filters
          </Button>
        )}
        <Select value={assignmentType} onValueChange={(value) => setAssignmentType(value as "ALL" | LeadAssignmentType)}>
          <SelectTrigger className="w-full sm:w-[190px]"><SelectValue placeholder="Assignment type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All assignment types</SelectItem>
            <SelectItem value={LeadAssignmentType.TELECALLING}>Telecalling</SelectItem>
            <SelectItem value={LeadAssignmentType.COUNSELLING}>Counselling</SelectItem>
          </SelectContent>
        </Select>

        <Select value={applicationType} onValueChange={(value) => setApplicationType(value as "ALL" | ApplicationType)}>
          <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Application" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All applications</SelectItem>
            <SelectItem value={ApplicationType.STUDY}>Study Abroad</SelectItem>
            <SelectItem value={ApplicationType.TOURIST}>Tourist Visa</SelectItem>
          </SelectContent>
        </Select>

        <Select value={preferredCountry} onValueChange={(value) => setPreferredCountry(value as "ALL" | Country)}>
          <SelectTrigger className="w-full sm:w-[220px]"><SelectValue placeholder="Country" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All countries</SelectItem>
            {Object.values(Country).map((country) => (
              <SelectItem key={country} value={country}>{enumLabel(country)}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        
      </div>

      <DataTable
        columns={leadsColumns}
        data={data?.leads ?? []}
        // Click a row = open the client profile (buttons and menus in the row keep their own action).
        onRowClick={(lead) => router.push(`/clients/${lead.clientId}?lead=${lead.id}`)}
        emptyMessage="No leads found for the selected period."
        manualPagination
        rowCount={data?.pagination.total ?? 0}
        pagination={pagination}
        onPaginationChange={(updater) => setPagination((previous) => updater instanceof Function ? updater(previous) : updater)}
        sorting={sorting}
        onSortingChange={(updater) => {
          setSorting((previous) => updater instanceof Function ? updater(previous) : updater);
          setPagination((previous) => ({ ...previous, pageIndex: 0 }));
        }}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search name, phone, email or country..."
        isFetching={isFetching}
        showSearch
        showDeleteAction={false}
        // Row click opens the lead profile once it is built (/leads/:id does not exist yet).
      />
    </div>
  );
}
