import { Suspense } from "react";

import { PermissionGate } from "@/components/auth/permission-gate";
import Container from "@/components/resuable-components/container";
import { LeadWorkspace } from "@/features/lead-work/components/lead-workspace";

// Counselling: the API (/api/lead-work/counselling) applies the same permission and limits the rows.
export const metadata = { title: "Counselling" };

export default function CounsellingPage() {
  return (
    <PermissionGate anyOf={["COUNSELLING_READ"]} message="Counselling is for counsellors (leads assigned to them).">
      <Container>
        <Suspense>
          <LeadWorkspace view="counselling" />
        </Suspense>
      </Container>
    </PermissionGate>
  );
}
