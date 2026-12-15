import { PermissionGate } from "@/components/auth/permission-gate";
import { PerformanceDetailView } from "@/features/call-performance/components/performance-detail";
import { resolveDateRange } from "@/lib/date-range";

type PageProps = { params: Promise<{ userId: string }>; searchParams: Promise<{ from?: string; to?: string }> };

// Admin: one telecaller's call performance (opened from the team table, keeps the dates).
export const metadata = { title: "Telecaller performance" };

export default async function TelecallerPerformancePage({ params, searchParams }: PageProps) {
  const [{ userId }, query] = await Promise.all([params, searchParams]);
  const range = resolveDateRange(query);
  const back = new URLSearchParams({ from: range.from, to: range.to }).toString();
  return (
    <PermissionGate anyOf={["CALL_PERFORMANCE_READ_ALL"]}>
      <PerformanceDetailView userId={userId} range={range} backHref={`/call-performance?${back}`} />
    </PermissionGate>
  );
}
