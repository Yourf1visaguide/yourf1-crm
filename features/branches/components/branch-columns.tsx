"use client";

import { ArrowUpDown, ImageIcon } from "lucide-react";
import { createColumnHelper } from "@tanstack/react-table";

import { Button } from "@/components/ui/button";
import { type DataTableFeatures } from "@/components/table/data-table-features";

import type { BranchListItem } from "../types";
import BranchActions from "./branch-actions";
import BranchStatusBadge from "./branch-status-badge";

const columnHelper = createColumnHelper<DataTableFeatures, BranchListItem>();

export const branchColumns = columnHelper.columns([
  columnHelper.accessor("name", {
    header: ({ column }) => (
      <Button variant="ghost" className="pl-0" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
        Branch
        <ArrowUpDown className="ml-2 size-4" />
      </Button>
    ),
    cell: ({ row }) => (
      <div className="min-w-40">
        <p className="font-medium">{row.original.name}</p>
        <p className="text-xs text-muted-foreground">{row.original.branchCode}</p>
      </div>
    ),
  }),

  columnHelper.display({
    id: "location",
    header: "Location",
    cell: ({ row }) => [row.original.city, row.original.state].filter(Boolean).join(", ") || "—",
  }),

  columnHelper.accessor("gstin", {
    header: "GSTIN",
    enableSorting: false,
    cell: ({ row }) => (row.original.gstin ? <span className="font-mono text-xs">{row.original.gstin}</span> : "—"),
  }),

  columnHelper.display({
    id: "invoice",
    header: "Invoice",
    cell: ({ row }) => (
      <div className="flex items-center gap-2">
        <span className="font-mono text-xs">{row.original.invoicePrefix ?? "—"}</span>
        {row.original.hasLetterhead && (
          <ImageIcon className="size-3.5 text-muted-foreground" aria-label="Has letterhead" />
        )}
      </div>
    ),
  }),

  columnHelper.accessor("activeStaff", {
    header: ({ column }) => (
      <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
        Staff
        <ArrowUpDown className="ml-2 size-4" />
      </Button>
    ),
    cell: ({ row }) => <span className="tabular-nums">{row.original.activeStaff}</span>,
  }),

  columnHelper.accessor("isActive", {
    header: "Status",
    cell: ({ row }) => <BranchStatusBadge isActive={row.original.isActive} />,
  }),

  columnHelper.display({
    id: "actions",
    header: "Action",
    cell: ({ row }) => <BranchActions branch={row.original} />,
  }),
]);
