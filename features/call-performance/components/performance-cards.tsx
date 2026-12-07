"use client";

import { BellRing, PhoneCall, UsersRound } from "lucide-react";

import { DataShowingCard } from "@/components/resuable-components/data-showing-card";

import type { PerformanceTotals } from "../types";

/** The three headline cards (same card as Users and Office reports). */
export function PerformanceCards({ totals, dateRangeLabel }: { totals: PerformanceTotals; dateRangeLabel: string }) {
  return (
    <section className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
      <DataShowingCard
        title="Leads assigned"
        dateRange={dateRangeLabel}
        value={totals.leadsAssigned.toLocaleString()}
        change={`${totals.leadsStillWithThem} still in telecalling · ${totals.leadsNotCalled} not called yet`}
        icon={UsersRound}
        variant="primary"
      />
      <DataShowingCard
        title="Calls made"
        dateRange={dateRangeLabel}
        value={totals.callsMade.toLocaleString()}
        change={`${totals.callsReached} reached · ${totals.callsNotPicked} not picked`}
        icon={PhoneCall}
        variant="success"
      />
      <DataShowingCard
        title="Alerts sent to Admin"
        dateRange={dateRangeLabel}
        value={totals.alertsEscalated.toLocaleString()}
        change={`Due calls not done in time · ${totals.alertsOnTime} of ${totals.alertsDue} done on time`}
        icon={BellRing}
        variant="danger"
      />
    </section>
  );
}
