"use client";

import * as React from "react";
import type { SortingState } from "@tanstack/react-table";
import { AlertCircle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { DataTable } from "@/components/table/data-table";
import { DataTableSkeleton } from "@/features/users/components/data-table-skelton";

import { useBranchesManage } from "../api/use-branches-manage";
import { useBranchSheet } from "../store/use-branch-sheet";
import { branchColumns } from "./branch-columns";

export function BranchesTable() {
  const onOpen = useBranchSheet((state) => state.onOpen);
  const { data, isPending, isFetching, isError, refetch } = useBranchesManage();
  const [sorting, setSorting] = React.useState<SortingState>([]);

  if (isPending) {
    return <DataTableSkeleton />;
  }

  if (isError) {
    return (
      <div className="flex min-h-80 items-center justify-center rounded-xl border bg-card">
        <div className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-destructive/10">
            <AlertCircle className="size-5 text-destructive" />
          </div>
          <h3 className="text-sm font-semibold text-foreground">Unable to load branches</h3>
          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
            We couldn&apos;t retrieve the branch list. Please try again.
          </p>
          <Button variant="outline" size="sm" className="mt-5" onClick={() => refetch()}>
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
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Branches</h1>
          <p className="text-sm text-muted-foreground">
            Manage offices, their invoice details and whether they are active.
          </p>
        </div>

        <Can anyOf="BRANCH_CREATE">
        <Button size="default" onClick={() => onOpen("new")} className="w-full sm:w-auto">
          Add Branch
        </Button>
        </Can>
      </div>

      <DataTable
        columns={branchColumns}
        data={data?.branches ?? []}
        getRowId={(row) => row.id}
        emptyMessage="No branches yet. Add your first branch."
        sorting={sorting}
        onSortingChange={(updater) =>
          setSorting((previous) => (updater instanceof Function ? updater(previous) : updater))
        }
        isFetching={isFetching}
        showSearch={false}
        showDeleteAction={false}
      />
    </div>
  );
}
