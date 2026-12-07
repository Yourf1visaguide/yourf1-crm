"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { chatKeys, useChatRealtimeSync, useChatUnread } from "../api/use-chat";
import { desktopAlertsSupported, getChatPreference, playChatSound } from "../chat-preferences";
import type { ChatList } from "../schemas";

/**
 * Mounted once for the whole app: keeps chat data fresh from real-time events, and for a new
 * message from someone else plays a sound and (if allowed) shows a desktop pop-up.
 * The pop-up says WHO wrote, never what (the text is private and the screen may be shared).
 */
export function ChatAlerts() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const me = useChatUnread().data?.me;

  useChatRealtimeSync((event) => {
    if (!me || event.fromUserId === me) return; // my own message from another tab
    const watching =
      document.visibilityState === "visible" && window.location.pathname === "/chat" && new URLSearchParams(window.location.search).get("with") === event.fromUserId;
    if (watching) return;

    if (getChatPreference("sound")) playChatSound();

    if (getChatPreference("desktop") && desktopAlertsSupported() && Notification.permission === "granted" && document.visibilityState !== "visible") {
      const list = queryClient.getQueryData<ChatList>(chatKeys.list);
      const name = list?.items.find((item) => item.id === event.fromUserId)?.name ?? "a colleague";
      const popup = new Notification(`New message from ${name}`, { body: "Open the chat to read it.", tag: `chat-${event.conversationId}` });
      popup.onclick = () => {
        window.focus();
        router.push(`/chat?with=${encodeURIComponent(event.fromUserId)}`);
        popup.close();
      };
    }
  });

  return null;
}
