import type {
  ConversationChannel,
  ConversationStatus,
  LeadStatus,
  MessageDirection,
  MessageStatus,
  MessageType,
} from "@/prisma/generated/prisma/enums";

import type { InboxTag, RouteDepartment } from "./routing";

/** Routed to Filing / Teaching / Finance (null = not routed). */
export type ConversationRoute = {
  department: RouteDepartment;
  routedBy: string | null;
  routedAt: string | null;
  answeredAt: string | null; // the department answered with an internal note
};

export type ConversationListItem = {
  id: string;
  displayName: string;
  // "+91…", "@username" or "WhatsApp user" (never empty).
  handle: string;
  status: ConversationStatus;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  // The customer wrote last and nobody has answered yet.
  needsReply: boolean;
  lead: { id: string; leadCode: string; status: LeadStatus } | null;
  assignedTo: { id: string; name: string } | null;
  tags: InboxTag[];
  route: ConversationRoute | null;
  // Past the reply time (Admin alerted).
  replyOverdue: boolean;
};

export type ConversationListResponse = {
  conversations: ConversationListItem[];
  hasMore: boolean;
};

export type ConversationDetail = {
  id: string;
  displayName: string;
  handle: string;
  phone: string | null;
  username: string | null;
  status: ConversationStatus;
  branchName: string;
  lead: { id: string; leadCode: string; status: LeadStatus } | null;
  assignedTo: { id: string; name: string } | null;
  // Free-form messages are allowed until this time (24 h after the customer's last WhatsApp
  // message); null = window closed, only templates.
  windowExpiresAt: string | null;
  // Branch has an active WhatsApp number to send from.
  canSend: boolean;
  // Why sending is not possible (no number, read-only branch, no permission...).
  sendBlockedReason: string | null;
  tags: InboxTag[];
  route: ConversationRoute | null;
  // Reply-time clock: due time while the student waits for a staff reply (null = not waiting).
  replyDueAt: string | null;
  replyOverdue: boolean;
  canNote: boolean; // write internal notes
  canTag: boolean;
  canRoute: boolean;
};

/** Internal note: staff only, never sent to WhatsApp. routedTo = the note that routed the chat. */
export type ConversationNoteItem = {
  id: string;
  body: string;
  routedTo: RouteDepartment | null;
  createdAt: string;
  author: { id: string; name: string };
};

export type MessageItem = {
  id: string;
  direction: MessageDirection;
  channel: ConversationChannel;
  type: MessageType;
  status: MessageStatus;
  body: string | null;
  messageAt: string;
  templateName: string | null;
  failureReason: string | null;
  sentByName: string | null;
  // Media can be loaded from /api/conversations/:id/messages/:messageId/media.
  hasMedia: boolean;
  mimeType: string | null;
  fileName: string | null;
  // Lead Ads form answers.
  formAnswers: Record<string, string> | null;
  location: { latitude: number; longitude: number } | null;
  replyTo: { id: string; preview: string } | null;
};

export type MessagePage = {
  messages: MessageItem[]; // oldest first
  // Pass as ?before= to load older messages; null = no more.
  nextCursor: string | null;
};
