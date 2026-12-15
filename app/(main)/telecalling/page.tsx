import { Suspense } from "react";

import { PermissionGate } from "@/components/auth/permission-gate";
import Container from "@/components/resuable-components/container";
import { LeadWorkspace } from "@/features/lead-work/components/lead-workspace";

// Telecalling: the API (/api/lead-work/telecalling) applies the same permission and limits the rows.
export const metadata = { title: "Telecalling" };

export default function TelecallingPage() {
  return (
    <PermissionGate anyOf={["TELECALLING_READ"]} message="Telecalling is for telecallers (leads assigned to them for calling).">
      <Container>
        <Suspense>
          <LeadWorkspace view="telecalling" />
        </Suspense>
      </Container>
    </PermissionGate>
  );
}
