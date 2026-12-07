"use client";

import { usePermission } from "@/hooks/use-permission";

import { PerformanceDetailView } from "./performance-detail";
import { TeamPerformance } from "./team-performance";

/** Admin sees the team table; a telecaller goes straight to their own page. */
export function CallPerformanceHome({ range }: { range: { from: string; to: string } }) {
  const seesAll = usePermission("CALL_PERFORMANCE_READ_ALL");
  return seesAll ? <TeamPerformance range={range} /> : <PerformanceDetailView userId="me" range={range} />;
}
