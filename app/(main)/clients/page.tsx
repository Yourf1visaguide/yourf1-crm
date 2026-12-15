import { resolveDateRange } from "@/lib/date-range";
import { PermissionGate } from "@/components/auth/permission-gate";
import Container from "@/components/resuable-components/container";
import LeadsTable from "@/features/clients/components/leads-table";
import { LeadsSummaryCard } from "@/features/clients/components/leads-summary-card";
import LeadInsights from "@/features/clients/components/lead-insights";
import LeadSheetProvider from "@/features/clients/providers/lead-sheet-provider";

type ReportsPageProps = {
  searchParams: Promise<{
    from?: string;
    to?: string;
  }>;
};

// Clients = every lead (manual, WhatsApp, Facebook, IVR): Admin + Reception.
// Telecallers / counsellors work in their own sections (Telecalling / Counselling).
export const metadata = { title: "Clients" };

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  const params = await searchParams;

  const { from, to } = resolveDateRange(params);

  return (
    <PermissionGate anyOf={["LEAD_READ_ALL"]}>
      <div>
        <LeadsSummaryCard from={from} to={to} />
        <Container>
          <div className="space-y-8">
            <LeadsTable from={from} to={to} />
          </div>
        </Container>
        <Container>
          <LeadInsights from={from} to={to} />
        </Container>
        <LeadSheetProvider />
      </div>
    </PermissionGate>
  );
}
