import { Suspense } from "react";

import Container from "@/components/resuable-components/container";
import { PermissionGate } from "@/components/auth/permission-gate";
import { InboxPage } from "@/features/conversations/components/inbox-page";

// Inbox: everyone with conversation access (all of the branch, or only their assigned leads).
export const metadata = { title: "Inbox" };

export default function Inbox() {
  return (
    <PermissionGate anyOf={["CONVERSATION_READ_ALL", "CONVERSATION_READ_ASSIGNED"]}>
      <Container>
        {/* useSearchParams (open conversation in the URL) needs a Suspense boundary. */}
        <Suspense>
          <InboxPage />
        </Suspense>
      </Container>
    </PermissionGate>
  );
}
