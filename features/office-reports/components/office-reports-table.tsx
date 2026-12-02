"use client";

import * as React from "react";

import type {
  PaginationState,
  RowSelectionState,
  SortingState,
} from "@tanstack/react-table";

import { AlertCircle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/table/data-table";
import { DataTableSkeleton } from "@/features/users/components/data-table-skelton";

import { useOfficeReports } from "../api/use-office-reports";
import { useOfficeReportSheet } from "../store/use-office-report-sheet";
import { reportsColumns } from "./reports-columns";
import { useBranchContext } from "@/providers/branch-provider";
import { useBranchWriteGuard } from "@/hooks/use-branch-write-guard";
import { Can } from "@/components/auth/can";
import { useCurrentUser } from "@/hooks/use-current-user";

type OfficeReportTableProps = {
  from: string;
  to: string;
};

export default function OfficeReportTable({
  from,
  to,
}: OfficeReportTableProps) {
  const onOpen = useOfficeReportSheet(
    (state) => state.onOpen,
  );

  const [pagination, setPagination] =
    React.useState<PaginationState>({
      pageIndex: 0,
      pageSize: 10,
    });

  const [sorting, setSorting] =
    React.useState<SortingState>([]);

  const { selectedBranchId } = useBranchContext();

  // Reports are always created for the user's own branch, so check that one.
  const { guard } = useBranchWriteGuard();
  const { data: currentUser } = useCurrentUser();

  // A new branch or date range is a new result set: return to page 1.
  const filterKey = `${selectedBranchId}|${from}|${to}`;
  const [previousFilterKey, setPreviousFilterKey] = React.useState(filterKey);
  if (previousFilterKey !== filterKey) {
    setPreviousFilterKey(filterKey);
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  }

  const sort = sorting[0];

  const sortBy = sort?.id ?? "reportDate";
  const sortOrder = sort?.desc ? "desc" : "asc";

  const {
    data,
    isPending,
    isFetching,
    isError,
    refetch,
  } = useOfficeReports({
    from,
    to,
    pageIndex: pagination.pageIndex,
    pageSize: pagination.pageSize,
    sortBy,
    sortOrder,
  });

  if (isPending) {
    return <DataTableSkeleton />;
  }

  if (isError) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-xl border bg-card">
        <div className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-destructive/10">
            <AlertCircle className="size-5 text-destructive" />
          </div>

          <h3 className="text-sm font-semibold text-foreground">
            Unable to load office reports
          </h3>

          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
            We couldn't retrieve the office reports. Please
            try again.
          </p>

          <Button
            variant="outline"
            size="sm"
            className="mt-5"
            onClick={() => refetch()}
          >
            <RefreshCw className="mr-2 size-4" />
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="my-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Office Reports
          </h1>

          <p className="text-sm text-muted-foreground">
            Review daily office reports and checklist results.
          </p>
        </div>

        {/* Admin + Reception (OFFICE_REPORT_CREATE). */}
        <Can anyOf="OFFICE_REPORT_CREATE">
          <Button
            size="default"
            onClick={() => guard(() => onOpen("new"), currentUser?.branchId)}
            className="w-full sm:w-auto"
          >
            Add Office Report
          </Button>
        </Can>
      </div>

      <DataTable
        columns={reportsColumns}
        data={data?.reports ?? []}
        emptyMessage="No office reports found for the selected period."
        manualPagination
        rowCount={data?.pagination.total ?? 0}
        pagination={pagination}
        onPaginationChange={(updater) => {
          setPagination((previous) =>
            updater instanceof Function
              ? updater(previous)
              : updater,
          );
        }}
        sorting={sorting}
        onSortingChange={(updater) => {
          setSorting((previous) =>
            updater instanceof Function
              ? updater(previous)
              : updater,
          );

          setPagination((previous) => ({
            ...previous,
            pageIndex: 0,
          }));
        }}
        isFetching={isFetching}
        showSearch={false}
        showDeleteAction={false}
      />
    </div>
  );
}