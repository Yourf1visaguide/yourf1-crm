import { Suspense } from "react";

import { PermissionGate } from "@/components/auth/permission-gate";
import { ChatPage } from "@/features/chat/components/chat-page";

// Staff chat (every role). One-to-one with colleagues of the same branch; Admin with everyone.
export const metadata = { title: "Chat" };

export default function Page() {
  return (
    <PermissionGate anyOf={["CHAT_USE"]}>
      <Suspense>
        <ChatPage />
      </Suspense>
    </PermissionGate>
  );
}
