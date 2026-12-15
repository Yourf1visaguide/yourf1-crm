"use client";

import * as React from "react";

import { DataTable } from "@/components/table/data-table";

import { columns } from "./columns";

import { useEmployees } from "../api/use-employees";
import { SortingState } from "@tanstack/react-table";
import type { RowSelectionState } from "@tanstack/react-table";

import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { useDeactivateUsers } from "../api/use-deactivate-users";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTableSkeleton } from "./data-table-skelton";
import { useUserSheet } from "../store/use-user-sheet";
import { useBranchContext } from "@/providers/branch-provider";
import { useBranchWriteGuard } from "@/hooks/use-branch-write-guard";
import { usePermission } from "@/hooks/use-permission";

export function UsersTable({ from, to }: { from: string; to: string }) {
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});

  const { openConfirm } = useConfirmDialog();

  const deactivateUsers = useDeactivateUsers();
  const [pagination, setPagination] = React.useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const [search, setSearch] = React.useState("");
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const sort = sorting[0];

  const sortBy = sort?.id ?? "name";

  const sortOrder = sort?.desc ? "desc" : "asc";

  const { selectedBranchId, isReady: branchReady } = useBranchContext();
  const { guard, isBranchReadOnly } = useBranchWriteGuard();

  // Buttons only for people whose role allows the action (the API checks again).
  const canCreate = usePermission("EMPLOYEE_CREATE");
  const canDeactivate = usePermission("EMPLOYEE_DEACTIVE");
  const visibleColumns = React.useMemo(
    () => (canDeactivate ? columns : columns.filter((column) => column.id !== "select")),
    [canDeactivate],
  );

  // A new branch or date range is a new result set: drop selection, return to page 1.
  const filterKey = `${selectedBranchId}|${from}|${to}`;
  const [previousFilterKey, setPreviousFilterKey] = React.useState(filterKey);
  if (previousFilterKey !== filterKey) {
    setPreviousFilterKey(filterKey);
    setRowSelection({});
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  }

  const { data, isPending, isFetching, isError, refetch } = useEmployees({
    from,
    to,
    pageIndex: pagination.pageIndex,
    pageSize: pagination.pageSize,
    search,

    sortBy,
    sortOrder,
  });

  function handleDeactivateSelected() {
    const employeeIds = Object.keys(rowSelection);

    if (employeeIds.length === 0) {
      return;
    }

    // In "All branches" a selected row may belong to an inactive branch.
    const readOnlyRow = data?.employees.find(
      (employee) =>
        employeeIds.includes(employee.id) &&
        isBranchReadOnly(employee.user.branchId),
    );

    guard(() => openConfirm({
      title: `Deactivate ${employeeIds.length} employee${
        employeeIds.length === 1 ? "" : "s"
      }?`,

      description:
        "These employees will lose access to the CRM. Their historical HR, payroll, and other records will be preserved.",

      confirmLabel: "Deactivate",
      cancelLabel: "Cancel",

      variant: "destructive",

      onConfirm: async () => {
        await deactivateUsers.mutateAsync(employeeIds);

        setRowSelection({});
      },
    }), readOnlyRow?.user.branchId);
  }
  const onOpen = useUserSheet((state) => state.onOpen);

  if (branchReady && selectedBranchId === null) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-xl border bg-card px-6 text-center text-sm text-muted-foreground">
        No branch is assigned to your account. Ask an administrator for branch access.
      </div>
    );
  }

  if (isPending) {
    return <DataTableSkeleton />;
  }

  if (isError) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-xl border bg-card ">
        <div className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-destructive/10">
            <AlertCircle className="size-5 text-destructive" />
          </div>

          <h3 className="text-sm font-semibold text-foreground">
            Unable to load employees
          </h3>

          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
            We couldn&apos;t retrieve the employee list. Please try again.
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
    <div className="">
      <div className="flex flex-col gap-4 my-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Employees
          </h1>

          <p className="text-sm text-muted-foreground">&quot;Manage employees, roles, schedules and access.&quot;</p>
        </div>

        {canCreate && (
          <Button size="default" onClick={() => guard(() => onOpen("new"))} className="w-full sm:w-auto">
            Add Employee
          </Button>
        )}
      </div>
      <DataTable
        columns={visibleColumns}
        data={data?.employees ?? []}

        rowSelection={rowSelection}
        onRowSelectionChange={setRowSelection}

        getRowId={(row) => row.id}

        // Checkboxes + "Deactivate" only for people allowed to deactivate (Admin, HR).
        showDeleteAction={canDeactivate}
        onDeleteSelected={canDeactivate ? handleDeactivateSelected : undefined}
        deleteLabel="Deactivate"

        manualPagination
        rowCount={data?.pagination.total ?? 0}

        pagination={pagination}

        onPaginationChange={(updater) => {
          setPagination((previous) =>
            updater instanceof Function ? updater(previous) : updater,
          );

          // Selection is page-local.
          setRowSelection({});
        }}

        sorting={sorting}

        onSortingChange={(updater) => {
          setSorting((previous) =>
            updater instanceof Function ? updater(previous) : updater,
          );

          setPagination((previous) => ({
            ...previous,
            pageIndex: 0,
          }));

          setRowSelection({});
        }}

        search={search}

        onSearchChange={(value) => {
          setSearch(value);

          setPagination((previous) => ({
            ...previous,
            pageIndex: 0,
          }));

          setRowSelection({});
        }}

        isFetching={isFetching}
      />
    </div>
  );
}
