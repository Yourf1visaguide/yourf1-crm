"use client";

import * as React from "react";
import type { PaginationState, SortingState } from "@tanstack/react-table";
import { AlertCircle, RefreshCw } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { DataTable } from "@/components/table/data-table";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import CountTab from "@/features/clients/components/count-tab";
import { DataTableSkeleton } from "@/features/users/components/data-table-skelton";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

import { useLeadWork } from "../api/use-lead-work";
import type { LeadWorkListQuery } from "../schemas";
import type { LeadWorkItem } from "../types";
import { LEAD_WORK_CONFIG, type LeadWorkView } from "../views";
import { DueCallsPanel } from "./due-calls-panel";
import { LeadActionDialogs, type ActionKind, type ActionRequest } from "./lead-action-dialogs";
import { leadWorkColumns } from "./lead-work-columns";

const SORTABLE = ["clientName", "status", "source", "createdAt"] as const;

/** Telecalling / Counselling / Filing: same layout as Clients, with the section's own tabs. */
export function LeadWorkspace({ view }: { view: LeadWorkView }) {
  const config = LEAD_WORK_CONFIG[view];
  const searchParams = useSearchParams();
  const router = useRouter();
  // Notification links can open a tab directly, e.g. /telecalling?tab=visit.
  const [tab, setTab] = React.useState(() => {
    const requested = searchParams.get("tab");
    return config.tabs.some((item) => item.key === requested) ? (requested as string) : "all";
  });
  const [pagination, setPagination] = React.useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = React.useState<SortingState>([{ id: "createdAt", desc: true }]);
  const [search, setSearch] = React.useState("");
  const debouncedSearch = useDebouncedValue(search.trim());
  const [request, setRequest] = React.useState<ActionRequest | null>(null);

  // New tab or search = back to page 1 (render-time reset, no effect).
  const filterKey = `${tab}|${debouncedSearch}`;
  const [previousFilterKey, setPreviousFilterKey] = React.useState(filterKey);
  if (filterKey !== previousFilterKey) {
    setPreviousFilterKey(filterKey);
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  }

  const sort = sorting[0];
  const sortBy = (SORTABLE as readonly string[]).includes(sort?.id ?? "") ? (sort!.id as LeadWorkListQuery["sortBy"]) : "createdAt";
  const { data, isPending, isFetching, isError, error, refetch } = useLeadWork(view, {
    tab,
    page: pagination.pageIndex + 1,
    limit: pagination.pageSize,
    search: debouncedSearch,
    sortBy,
    sortOrder: sort?.desc ? "desc" : "asc",
  });

  const seesAll = data?.seesAll ?? false;
  const columns = React.useMemo(
    () => leadWorkColumns(view, seesAll, (lead: LeadWorkItem, kind: ActionKind) => setRequest({ kind, lead })),
    [view, seesAll],
  );

  if (isPending) return <DataTableSkeleton columns={8} />;

  if (isError) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-xl border bg-card">
        <div className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-destructive/10">
            <AlertCircle className="size-5 text-destructive" />
          </div>
          <h3 className="text-sm font-semibold">Unable to load leads</h3>
          <p className="mt-1.5 text-sm text-muted-foreground">{error.message || "Please try again."}</p>
          <Button variant="outline" size="sm" className="mt-5" onClick={() => refetch()}>
            <RefreshCw className="mr-2 size-4" /> Try again
          </Button>
        </div>
      </div>
    );
  }

  const counts = data.counts;

  return (
    <div>
      <div className="my-6 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{config.title}</h1>
        <p className="text-sm text-muted-foreground">{seesAll ? `${config.description} (Admin: everyone's leads.)` : config.description}</p>
      </div>

      {view === "telecalling" && <DueCallsPanel />}

      <div className="mb-5">
        <div className="hidden overflow-x-auto lg:block">
          <div className="inline-flex min-w-full items-center gap-1 rounded-xl p-1">
            {config.tabs.map((item) => (
              <CountTab key={item.key} active={tab === item.key} label={item.label} count={counts[item.key] ?? 0} onClick={() => setTab(item.key)} />
            ))}
          </div>
        </div>
        <div className="lg:hidden">
          <Select
            items={config.tabs.map((item) => ({ value: item.key, label: `${item.label} · ${counts[item.key] ?? 0}` }))}
            value={tab}
            onValueChange={(value) => value && setTab(value)}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {config.tabs.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  {item.label} · {counts[item.key] ?? 0}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={data.leads}
        // Click a row = open the client profile (the row menu keeps its own actions).
        onRowClick={(lead) => router.push(`/clients/${lead.clientId}?lead=${lead.id}`)}
        emptyMessage="No leads here."
        manualPagination
        rowCount={data.pagination.total}
        pagination={pagination}
        onPaginationChange={(updater) => setPagination((previous) => (updater instanceof Function ? updater(previous) : updater))}
        sorting={sorting}
        onSortingChange={(updater) => {
          setSorting((previous) => (updater instanceof Function ? updater(previous) : updater));
          setPagination((previous) => ({ ...previous, pageIndex: 0 }));
        }}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search name, phone, email or lead code..."
        isFetching={isFetching}
        showSearch
        showDeleteAction={false}
      />

      <LeadActionDialogs request={request} onClose={() => setRequest(null)} />
    </div>
  );
}
