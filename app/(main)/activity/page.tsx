import { PermissionGate } from "@/components/auth/permission-gate";
import Container from "@/components/resuable-components/container";
import { ActivityLog } from "@/features/activity/components/activity-log";
import { resolveDateRange } from "@/lib/date-range";

type ActivityPageProps = { searchParams: Promise<{ from?: string; to?: string }> };

// Activity (audit log): admin only (AUDIT_LOG_READ). The API checks the same permission.
// Dates: header date filter (URL); branch: header branch selector.
export const metadata = { title: "Activity" };

export default async function ActivityPage({ searchParams }: ActivityPageProps) {
  const { from, to } = resolveDateRange(await searchParams);

  return (
    <PermissionGate anyOf={["AUDIT_LOG_READ"]} message="Activity is visible to administrators only.">
      <Container>
        <ActivityLog from={from} to={to} />
      </Container>
    </PermissionGate>
  );
}
