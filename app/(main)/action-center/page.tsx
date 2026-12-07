import { Suspense } from "react";

import Container from "@/components/resuable-components/container";
import { PermissionGate } from "@/components/auth/permission-gate";
import { ActionCenterPage } from "@/features/action-center/components/action-center-page";

// Everyone: their own required actions (Admin: everyone's). Follows the branch selector.
export default function Page() {
  return (
    <PermissionGate anyOf={["ACTION_CENTER_READ"]}>
      <Container>
        <Suspense>
          <ActionCenterPage />
        </Suspense>
      </Container>
    </PermissionGate>
  );
}
