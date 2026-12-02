"use client";

import { AlertCircle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateRangeLabel, type DateRangeValue } from "@/lib/date-range";

import { useUserDashboard } from "../api/use-user-dashboard";
import { UserSummaryCards } from "./user-summary-cards";

export function UserSummarySection({ from, to }: DateRangeValue) {
  const { data, isPending, isError, refetch } = useUserDashboard({ from, to });

  if (isPending) {
    return (
      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-44 rounded-xl" />
        ))}
      </section>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex min-h-[220px] items-center justify-center rounded-xl bg-card">
        <div className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
          <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-destructive/10">
            <AlertCircle className="size-5 text-destructive" />
          </div>

          <h3 className="text-sm font-semibold">Unable to load employee summary</h3>

          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
            We couldn&apos;t retrieve the summary for the selected branch and period.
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
    <UserSummaryCards
      data={data}
      dateRangeLabel={formatDateRangeLabel({ from, to })}
    />
  );
}
