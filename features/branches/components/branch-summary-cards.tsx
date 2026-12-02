"use client";

import { Building2, CheckCircle2, Lock, Users } from "lucide-react";

import { DataShowingCard } from "@/components/resuable-components/data-showing-card";
import { Skeleton } from "@/components/ui/skeleton";

import { useBranchesManage } from "../api/use-branches-manage";

// Shares the list query with the table (one request).
export function BranchSummaryCards() {
  const { data, isPending, isError } = useBranchesManage();

  if (isPending) {
    return (
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-44 rounded-xl" />
        ))}
      </div>
    );
  }

  // The table below shows the error and retry button.
  if (isError || !data) return null;

  const { summary } = data;

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
      <DataShowingCard
        title="Branches"
        dateRange="All offices"
        value={summary.total.toLocaleString()}
        change={`${summary.active} active · ${summary.inactive} inactive`}
        icon={Building2}
        variant="primary"
      />
      <DataShowingCard
        title="Active"
        dateRange="Open for work"
        value={summary.active.toLocaleString()}
        change="Staff can sign in and work"
        icon={CheckCircle2}
        variant="success"
      />
      <DataShowingCard
        title="Inactive"
        dateRange="Read-only"
        value={summary.inactive.toLocaleString()}
        change="Data kept; staff locked out"
        icon={Lock}
        variant="warning"
      />
      {/* <DataShowingCard
        title="Active Staff"
        dateRange="Across all branches"
        value={summary.activeStaff.toLocaleString()}
        change="By primary branch"
        icon={Users}
        variant="violet"
      /> */}
    </div>
  );
}
