import { PermissionGate } from "@/components/auth/permission-gate";
import { CallPerformanceHome } from "@/features/call-performance/components/call-performance-home";
import { resolveDateRange } from "@/lib/date-range";

type PageProps = { searchParams: Promise<{ from?: string; to?: string }> };

// Call performance: Admin sees every telecaller; a telecaller sees their own numbers.
// Branch from the header selector, dates from the header date filter (default last 7 days).
export const metadata = { title: "Call performance" };

export default async function CallPerformancePage({ searchParams }: PageProps) {
  const range = resolveDateRange(await searchParams);
  return (
    <PermissionGate anyOf={["CALL_PERFORMANCE_READ_ALL", "CALL_PERFORMANCE_READ_OWN"]}>
      <CallPerformanceHome range={range} />
    </PermissionGate>
  );
}
