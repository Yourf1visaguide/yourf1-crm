import { Suspense } from "react";

import { PermissionGate } from "@/components/auth/permission-gate";
import Container from "@/components/resuable-components/container";
import { LeadWorkspace } from "@/features/lead-work/components/lead-workspace";

// Filing: the API (/api/lead-work/filing) applies the same permission and limits the rows.
export const metadata = { title: "Filing" };

export default function FilingPage() {
  return (
    <PermissionGate anyOf={["FILING_READ"]} message="Filing is for the filing team (converted leads of their branch).">
      <Container>
        <Suspense>
          <LeadWorkspace view="filing" />
        </Suspense>
      </Container>
    </PermissionGate>
  );
}
