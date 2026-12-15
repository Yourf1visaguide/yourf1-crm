import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";

import Container from "@/components/resuable-components/container";
import { getCurrentUser } from "@/lib/auth/get-current-user-server-side";
import { hasPermission } from "@/lib/auth/branch-access";
import { InboundEventsTable } from "@/features/integrations/events/inbound-events-table";

// Admin-only (BRANCH_UPDATE); the API enforces this too.
export const metadata = { title: "Inbound events" };

export default async function InboundEventsPage() {
  const user = await getCurrentUser();

  if (!user || !hasPermission(user.roles, "BRANCH_UPDATE")) {
    return (
      <Container>
        <div className="flex min-h-80 flex-col items-center justify-center gap-3 text-center">
          <ShieldAlert className="size-6 text-muted-foreground" />
          <h1 className="text-lg font-semibold">Administrators only</h1>
          <p className="max-w-sm text-sm text-muted-foreground">Only administrators can view inbound events.</p>
        </div>
      </Container>
    );
  }

  return (
    <Container>
      <div className="mb-6">
        <Link href="/settings/integrations" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          Integrations
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Inbound events</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Everything WhatsApp, Facebook/Instagram forms and the IVR sent to the CRM, and what happened to it.
          Failed or unrouted events can be reprocessed after fixing the integration.
        </p>
      </div>

      <InboundEventsTable />
    </Container>
  );
}
