/**
 * The real-time "doorbell" protocol, shared by the browser, Next.js and realtime/server.ts.
 *
 * Rule: events carry ids only, never message text. The browser then loads the data through the
 * normal API, which checks access. So even if a socket event went to the wrong place, nothing
 * private would leak. Client-safe: no Node imports here.
 */

// Server → browser.
export const REALTIME_EVENTS = {
  // A new chat message for you (load it through the API).
  chatMessage: "chat:message",
  // A message was edited or deleted.
  chatUpdated: "chat:updated",
  chatAccess: "chat:access",
  notificationsChanged: "notifications:changed",
  inboxChanged: "inbox:changed",
  // The other person read the conversation up to `readAt` (seen ticks).
  chatRead: "chat:read",
  // A colleague came online / went offline.
  presence: "presence",
  // Everyone you can see who is online right now (sent once after connecting).
  presenceSnapshot: "presence:snapshot",
} as const;

export type RealtimeEvent = (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];

// Browser → server. The ONLY thing a browser may send: a fresh ticket to stay connected.
export const CLIENT_EVENTS = { authRefresh: "auth:refresh" } as const;

export type InboxChangedEvent = { conversationId: string; scope: "conversation" | "messages" };
export type ChatMessageEvent = { conversationId: string; messageId: string; fromUserId: string };
export type ChatUpdatedEvent = { conversationId: string; messageId: string };
export type ChatReadEvent = { conversationId: string; byUserId: string; readAt: string };
export type PresenceEvent = { userId: string; online: boolean };
export type PresenceSnapshotEvent = { userIds: string[] };

// Events Next.js may ask the real-time server to send (anything else is refused there).
export const PUBLISHABLE_EVENTS: readonly RealtimeEvent[] = [REALTIME_EVENTS.chatMessage, REALTIME_EVENTS.chatUpdated, REALTIME_EVENTS.chatRead, REALTIME_EVENTS.chatAccess, REALTIME_EVENTS.inboxChanged, REALTIME_EVENTS.notificationsChanged];

export function isPublishableEvent(value: unknown): value is RealtimeEvent {
  return typeof value === "string" && (PUBLISHABLE_EVENTS as readonly string[]).includes(value);
}
