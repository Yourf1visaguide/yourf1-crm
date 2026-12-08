import "server-only";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { prisma } from "@/lib/prisma";
import { REALTIME_EVENTS } from "@/lib/realtime/events";
import { publishToUsers } from "@/lib/realtime/publish";
import { attachStoredFile, deleteStoredFile } from "@/lib/uploads/upload-service";
import { Prisma } from "@/prisma/generated/prisma/client";
import { requireProfileAccess } from "@/features/client-profile/server/profile-access";

import { personHandle } from "@/features/activity/describe";
import { EDIT_WINDOW_MS, type ChatClientCard, type ChatList, type ChatMessage, type ChatThread, type SendMessageInput } from "../schemas";
import { chatPartnersWhere, chatPersonSelect, requireChatPartner, sortedPair, toChatPerson, type ChatActor } from "./chat-access";

/**
 * Staff chat. Every change: database first, then the real-time "doorbell" (ids only) after commit.
 * Messages are private between the two people: no one else (not even Admin) can read them here.
 */

const PAGE_SIZE = 40;

const messageSelect = {
  id: true,
  senderId: true,
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  file: { select: { originalName: true, mimeType: true, sizeBytes: true } },
} satisfies Prisma.ChatMessageSelect;

type MessageRow = Prisma.ChatMessageGetPayload<{ select: typeof messageSelect }>;

export function chatFileUrl(messageId: string) {
  return `/api/chat/files/${messageId}`;
}

function toMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    senderId: row.senderId,
    body: row.deletedAt ? "" : row.body,
    attachment:
      row.file && !row.deletedAt ? { name: row.file.originalName, mimeType: row.file.mimeType, sizeBytes: row.file.sizeBytes, url: chatFileUrl(row.id) } : null,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
}

function previewOf(row: { body: string; deletedAt: Date | null; file: { mimeType: string } | null }) {
  if (row.deletedAt) return "Message deleted";
  const text = row.body.trim().replace(/\s+/g, " ");
  if (text) return text.length > 80 ? `${text.slice(0, 80)}…` : text;
  if (row.file) return row.file.mimeType === "application/pdf" ? "PDF" : "Photo";
  return null;
}

/** My side of a conversation: which "last read" column is mine / the partner's. */
function sides(conversation: { userAId: string; userALastReadAt: Date | null; userBLastReadAt: Date | null }, me: string) {
  const iAmA = conversation.userAId === me;
  return { mine: iAmA ? conversation.userALastReadAt : conversation.userBLastReadAt, theirs: iAmA ? conversation.userBLastReadAt : conversation.userALastReadAt };
}

// ---------------------------------------------------------------------------------- unread

/** Unread messages per conversation (messages from the partner after my "last read"). */
async function unreadByConversation(me: string): Promise<Map<string, number>> {
  const rows = await prisma.$queryRaw<{ conversationId: string; unread: number }[]>`
    SELECT m."conversationId", COUNT(*)::int AS unread
    FROM "ChatMessage" m
    JOIN "ChatConversation" c ON c.id = m."conversationId"
    WHERE (c."userAId" = ${me} OR c."userBId" = ${me})
      AND m."senderId" <> ${me}
      AND m."deletedAt" IS NULL
      AND m."createdAt" > COALESCE(CASE WHEN c."userAId" = ${me} THEN c."userALastReadAt" ELSE c."userBLastReadAt" END, 'epoch'::timestamp)
    GROUP BY m."conversationId"`;
  return new Map(rows.map((row) => [row.conversationId, row.unread]));
}

/** Sidebar badge. */
export async function chatUnreadTotal(actor: ChatActor) {
  const partner = chatPartnersWhere(actor);
  const [eligible, counts] = await Promise.all([
    prisma.chatConversation.findMany({
      where: { OR: [{ userAId: actor.id, userB: partner }, { userBId: actor.id, userA: partner }] },
      select: { id: true },
    }),
    unreadByConversation(actor.id),
  ]);
  return eligible.reduce((sum, row) => sum + (counts.get(row.id) ?? 0), 0);
}

// ------------------------------------------------------------------------------------ list

/** Everyone I may chat with, with the last message and unread count. Recent chats first. */
export async function listChats(actor: ChatActor): Promise<ChatList> {
  const [people, conversations, unread] = await Promise.all([
    prisma.user.findMany({ where: chatPartnersWhere(actor), select: chatPersonSelect, orderBy: { name: "asc" } }),
    prisma.chatConversation.findMany({
      where: { OR: [{ userAId: actor.id }, { userBId: actor.id }] },
      select: {
        id: true,
        userAId: true,
        userBId: true,
        lastMessageAt: true,
        userA: { select: { id: true, name: true, username: true } },
        userB: { select: { id: true, name: true, username: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { senderId: true, body: true, deletedAt: true, file: { select: { mimeType: true } } } },
      },
    }),
    unreadByConversation(actor.id),
  ]);

  const byPartner = new Map(conversations.map((row) => [row.userAId === actor.id ? row.userBId : row.userAId, row]));
  const items: ChatList["items"] = people.map((person) => {
    const conversation = byPartner.get(person.id);
    const last = conversation?.messages[0];
    return {
      ...toChatPerson(person),
      available: true,
      conversationId: conversation?.id ?? null,
      lastMessageAt: conversation?.lastMessageAt?.toISOString() ?? null,
      preview: last ? previewOf(last) : null,
      previewFromMe: last?.senderId === actor.id,
      unread: conversation ? (unread.get(conversation.id) ?? 0) : 0,
    };
  });
  const allowedIds = new Set(people.map((person) => person.id));
  for (const conversation of conversations) {
    const partner = conversation.userAId === actor.id ? conversation.userB : conversation.userA;
    if (!allowedIds.has(partner.id)) {
      items.push({ id: partner.id, name: partner.name, handle: partner.username ?? "", role: null, branchName: null,
        available: false, conversationId: conversation.id, lastMessageAt: null, preview: null, previewFromMe: false, unread: 0 });
    }
  }
  // Recent conversations first, then everyone else A–Z.
  items.sort((a, b) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? "") || a.name.localeCompare(b.name));
  return { me: actor.id, myHandle: personHandle(actor), items, unreadTotal: items.reduce((sum, item) => sum + item.unread, 0) };
}

// ---------------------------------------------------------------------------------- thread

/** Messages with one person, newest page first (`before` = load older). */
export async function getThread(actor: ChatActor, partnerId: string, before: string | null): Promise<ChatThread> {
  const partner = await requireChatPartner(actor, partnerId);
  const conversation = await prisma.chatConversation.findUnique({
    where: { userAId_userBId: sortedPair(actor.id, partner.id) },
    select: { id: true, userAId: true, userALastReadAt: true, userBLastReadAt: true },
  });
  if (!conversation) return { conversationId: null, partner: toChatPerson(partner), messages: [], olderCursor: null, partnerReadAt: null };

  if (before) {
    const cursor = await prisma.chatMessage.findFirst({ where: { id: before, conversationId: conversation.id }, select: { id: true } });
    if (!cursor) throw new ApiError("NOT_FOUND", "Message not found.", 404);
  }
  const rows = await prisma.chatMessage.findMany({
    where: { conversationId: conversation.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
    select: messageSelect,
  });
  const page = rows.slice(0, PAGE_SIZE);
  return {
    conversationId: conversation.id,
    partner: toChatPerson(partner),
    messages: page.reverse().map(toMessage),
    olderCursor: rows.length > PAGE_SIZE ? (page[0]?.id ?? null) : null,
    partnerReadAt: sides(conversation, actor.id).theirs?.toISOString() ?? null,
  };
}

// ------------------------------------------------------------------------------------ send

export async function sendMessage(actor: ChatActor, input: SendMessageInput): Promise<ChatMessage> {
  const partner = await requireChatPartner(actor, input.toUserId);
  // Same id sent again (retry after a timeout): return what was saved, never a duplicate.
  const existing = await prisma.chatMessage.findUnique({ where: { id: input.id }, select: { ...messageSelect, conversation: { select: { userAId: true, userBId: true } } } });
  if (existing) {
    if (existing.senderId !== actor.id || ![existing.conversation.userAId, existing.conversation.userBId].includes(partner.id)) throw new ApiError("CONFLICT", "Message id already used.", 409);
    return toMessage(existing);
  }

  const now = new Date();
  const pair = sortedPair(actor.id, partner.id);
  const iAmA = pair.userAId === actor.id;

  let saved: { conversationId: string; row: MessageRow };
  try {
    saved = await prisma.$transaction(async (tx) => {
      const conversation = await tx.chatConversation.upsert({
        where: { userAId_userBId: pair },
        create: { ...pair, lastMessageAt: now, ...(iAmA ? { userALastReadAt: now } : { userBLastReadAt: now }) },
        // My own message: I have obviously read the conversation up to now.
        update: { lastMessageAt: now, ...(iAmA ? { userALastReadAt: now } : { userBLastReadAt: now }) },
        select: { id: true },
      });
      if (input.fileId) await attachStoredFile(tx, { fileId: input.fileId, purpose: "CHAT_FILE", actorId: actor.id });
      const row = await tx.chatMessage.create({
        data: { id: input.id, conversationId: conversation.id, senderId: actor.id, body: input.body.trim(), fileId: input.fileId ?? null, createdAt: now },
        select: messageSelect,
      });
      return { conversationId: conversation.id, row };
    });
  } catch (error) {
    // Two identical retries at the same moment: the second one loses the race; return the first.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const winner = await prisma.chatMessage.findUnique({ where: { id: input.id, conversation: sortedPair(actor.id, partner.id) }, select: messageSelect });
      if (winner && winner.senderId === actor.id) return toMessage(winner);
    }
    throw error;
  }

  // After commit. Both people (my other tabs/devices update too).
  await publishToUsers([partner.id, actor.id], REALTIME_EVENTS.chatMessage, { conversationId: saved.conversationId, messageId: input.id, fromUserId: actor.id });
  return toMessage(saved.row);
}

// ----------------------------------------------------------------------------- edit / delete

async function ownMessage(actor: ChatActor, messageId: string) {
  const message = await prisma.chatMessage.findUnique({
    where: { id: messageId },
    select: { id: true, senderId: true, body: true, fileId: true, createdAt: true, deletedAt: true, conversation: { select: { id: true, userAId: true, userBId: true } } },
  });
  // Someone else's message looks like "not found".
  if (!message || message.senderId !== actor.id) throw new ApiError("NOT_FOUND", "Message not found.", 404);
  await requireChatPartner(actor, message.conversation.userAId === actor.id ? message.conversation.userBId : message.conversation.userAId);
  if (message.deletedAt) throw new ApiError("BAD_REQUEST", "This message was deleted.", 400);
  return message;
}

export async function editMessage(actor: ChatActor, messageId: string, body: string): Promise<ChatMessage> {
  const message = await ownMessage(actor, messageId);
  if (Date.now() - message.createdAt.getTime() > EDIT_WINDOW_MS) throw new ApiError("BAD_REQUEST", "Messages can be edited for 24 hours only.", 400);
  const text = body.trim();
  if (text === message.body) {
    const row = await prisma.chatMessage.findUniqueOrThrow({ where: { id: messageId }, select: messageSelect });
    return toMessage(row);
  }

  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.chatMessage.update({ where: { id: messageId }, data: { body: text, editedAt: new Date() }, select: messageSelect });
    // The fact only, never the text (chats are private).
    await writeAudit(tx, { actorId: actor.id, action: "CHAT_MESSAGE_EDITED", entityType: "ChatMessage", entityId: messageId, metadata: {} });
    return updated;
  });
  const { conversation } = message;
  await publishToUsers([conversation.userAId, conversation.userBId], REALTIME_EVENTS.chatUpdated, { conversationId: conversation.id, messageId });
  return toMessage(row);
}

/** Delete for everyone: text and file are removed; the row stays as "This message was deleted". */
export async function deleteMessage(actor: ChatActor, messageId: string) {
  const message = await ownMessage(actor, messageId);
  await prisma.$transaction(async (tx) => {
    await tx.chatMessage.update({ where: { id: messageId }, data: { body: "", fileId: null, deletedAt: new Date() } });
    await writeAudit(tx, { actorId: actor.id, action: "CHAT_MESSAGE_DELETED", entityType: "ChatMessage", entityId: messageId, metadata: { hadFile: Boolean(message.fileId) } });
  });
  // The file is no longer referenced: remove its bytes too.
  if (message.fileId) await deleteStoredFile(message.fileId, { actorId: actor.id });
  const { conversation } = message;
  await publishToUsers([conversation.userAId, conversation.userBId], REALTIME_EVENTS.chatUpdated, { conversationId: conversation.id, messageId });
  return { id: messageId };
}

// ------------------------------------------------------------------------------------ read

/** I have read the conversation with this person up to now (seen ticks for them). */
export async function markRead(actor: ChatActor, partnerId: string) {
  const partner = await requireChatPartner(actor, partnerId);
  const pair = sortedPair(actor.id, partner.id);
  const conversation = await prisma.chatConversation.findUnique({
    where: { userAId_userBId: pair },
    select: { id: true, userAId: true, userALastReadAt: true, userBLastReadAt: true, lastMessageAt: true },
  });
  if (!conversation?.lastMessageAt) return { updated: false };
  // Nothing new since my last read: no write, no event.
  const mine = sides(conversation, actor.id).mine;
  if (mine && mine >= conversation.lastMessageAt) return { updated: false };

  const now = new Date();
  await prisma.chatConversation.update({
    where: { id: conversation.id },
    data: pair.userAId === actor.id ? { userALastReadAt: now } : { userBLastReadAt: now },
  });
  await publishToUsers([partner.id, actor.id], REALTIME_EVENTS.chatRead, { conversationId: conversation.id, byUserId: actor.id, readAt: now.toISOString() });
  return { updated: true };
}

// ------------------------------------------------------------------------------------ files

/** A chat attachment, only for the two people in that conversation. */
export async function getChatFile(actor: ChatActor, messageId: string) {
  const message = await prisma.chatMessage.findUnique({
    where: { id: messageId },
    select: {
      deletedAt: true,
      conversation: { select: { userAId: true, userBId: true } },
      file: { select: { driver: true, storageKey: true, mimeType: true, sizeBytes: true, sha256: true, originalName: true } },
    },
  });
  const participant = message && (message.conversation.userAId === actor.id || message.conversation.userBId === actor.id);
  if (!message || !participant || message.deletedAt || !message.file) throw new ApiError("NOT_FOUND", "File not found.", 404);
  await requireChatPartner(actor, message.conversation.userAId === actor.id ? message.conversation.userBId : message.conversation.userAId);
  return message.file;
}

// ------------------------------------------------------------------------------ client card

/** A pasted client-profile link shows a small card — only if the reader may open that client. */
export async function clientCard(clientId: string): Promise<ChatClientCard> {
  try {
    const { client, visibleLeads } = await requireProfileAccess(clientId);
    const details = await prisma.client.findUnique({ where: { id: client.id }, select: { givenName: true, surname: true, clientCode: true } });
    const latest = visibleLeads.at(-1);
    return {
      access: "allowed",
      clientId: client.id,
      name: [details?.givenName, details?.surname].filter(Boolean).join(" ") || "Client",
      clientCode: details?.clientCode ?? null,
      status: latest?.status ?? null,
    };
  } catch (error) {
    if (error instanceof ApiError && error.status !== 401) return { access: "restricted" };
    throw error;
  }
}
