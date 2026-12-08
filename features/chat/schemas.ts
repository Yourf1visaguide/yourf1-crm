import { z } from "zod";

/**
 * Staff chat: requests and responses. Client-safe.
 */

export const MAX_MESSAGE_LENGTH = 4000;
// The sender may edit a message for this long (then it is final). Delete is allowed any time.
export const EDIT_WINDOW_MS = 24 * 60 * 60_000;
// Fallback refresh when the real-time connection is down (user's choice: low server load).
export const CHAT_FALLBACK_REFRESH_MS = 3 * 60_000;

const id = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "Invalid id.");

export const sendMessageSchema = z
  .object({
    // Made by the browser before sending: a retry with the same id never duplicates.
    id: z.string().uuid("Invalid message id."),
    toUserId: id,
    body: z.string().max(MAX_MESSAGE_LENGTH, `A message can have at most ${MAX_MESSAGE_LENGTH} characters.`).default(""),
    fileId: id.optional(),
  })
  .refine((value) => value.body.trim().length > 0 || value.fileId, { message: "Write a message or attach a file." });

export const editMessageSchema = z.object({
  body: z.string().max(MAX_MESSAGE_LENGTH).refine((value) => value.trim().length > 0, "The message cannot be empty."),
});

export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export type ChatPerson = {
  id: string;
  name: string;
  handle: string; // username or e-mail handle (for @mentions)
  role: string | null;
  branchName: string | null;
};

export type ChatListItem = ChatPerson & {
  available: boolean;
  conversationId: string | null;
  lastMessageAt: string | null;
  preview: string | null; // short text, "Photo", "PDF" or "Message deleted"
  previewFromMe: boolean;
  unread: number;
};

export type ChatList = { me: string; myHandle: string; items: ChatListItem[]; unreadTotal: number };

export type ChatAttachment = { name: string; mimeType: string; sizeBytes: number; url: string };

export type ChatMessage = {
  id: string;
  senderId: string;
  body: string;
  attachment: ChatAttachment | null;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
};

export type ChatThread = {
  conversationId: string | null;
  partner: ChatPerson;
  messages: ChatMessage[]; // oldest → newest
  olderCursor: string | null; // pass as ?before= to load older messages
  partnerReadAt: string | null; // seen ticks: my messages up to here were read
};

export type ChatClientCard =
  | { access: "allowed"; clientId: string; name: string; clientCode: string | null; status: string | null }
  | { access: "restricted" };
