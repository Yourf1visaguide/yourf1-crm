import { Suspense } from "react";

import Container from "@/components/resuable-components/container";
import { PermissionGate } from "@/components/auth/permission-gate";
import { InboxPage } from "@/features/conversations/components/inbox-page";

// Inbox: everyone with conversation access (all of the branch, only their assigned leads, or —
// Filing / Teaching / Finance — only chats routed to their department).
export const metadata = { title: "Inbox" };

export default function Inbox() {
  return (
    <PermissionGate anyOf={["CONVERSATION_READ_ALL", "CONVERSATION_READ_ASSIGNED", "CONVERSATION_READ_ROUTED"]}>
      <Container>
        {/* useSearchParams (open conversation in the URL) needs a Suspense boundary. */}
        <Suspense>
          <InboxPage />
        </Suspense>
      </Container>
    </PermissionGate>
  );
}
