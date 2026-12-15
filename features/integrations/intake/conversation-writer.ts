import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";

import { startReplyClock } from "@/features/conversations/server/inbox-sla";

import type { ConversationEntryInput } from "../core/types";

const PREVIEW_LENGTH = 120;

/**
 * Adds an inbound entry to the client's conversation (one per client; created on first contact).
 * Runs inside the intake transaction, after the identity locks, so check-then-insert is safe.
 * Returns the message id, or the existing one when the provider re-sent the same message.
 */
export async function addInboundConversationEntry(
  tx: Prisma.TransactionClient,
  params: {
    branchId: string;
    clientId: string;
    contact: { phone: string | null; waUserId: string | null; username: string | null; name: string | null };
    // Set when this contact created a lead; existing conversations keep their current lead.
    newLeadId: string | null;
    endpointId: string;
    entry: ConversationEntryInput;
  },
): Promise<string> {
  const { entry, contact } = params;

  const duplicate = await tx.conversationMessage.findUnique({
    where: { channel_externalMessageId: { channel: entry.channel, externalMessageId: entry.externalMessageId } },
    select: { id: true },
  });
  if (duplicate) return duplicate.id;

  const preview = (entry.body ?? labelFor(entry)).slice(0, PREVIEW_LENGTH);
  // Replies can only go out through a WhatsApp number, so only WhatsApp updates it.
  const isWhatsApp = entry.channel === "WHATSAPP";

  const conversation = await tx.conversation.upsert({
    where: { clientId: params.clientId },
    create: {
      branchId: params.branchId,
      clientId: params.clientId,
      contactPhone: contact.phone,
      contactWaId: entry.contactWaId ?? null,
      contactWaUserId: contact.waUserId,
      contactUsername: contact.username,
      contactName: contact.name,
      leadId: params.newLeadId,
      lastInboundEndpointId: isWhatsApp ? params.endpointId : null,
      lastMessageAt: entry.messageAt,
      lastInboundAt: entry.messageAt,
      lastMessagePreview: preview,
    },
    update: {
      ...(params.newLeadId ? { leadId: params.newLeadId } : {}),
      ...(entry.contactWaId ? { contactWaId: entry.contactWaId } : {}),
      ...(isWhatsApp ? { lastInboundEndpointId: params.endpointId } : {}),
      // Reopen: a new customer message needs attention again.
      status: "OPEN",
      closedAt: null,
      closedById: null,
      lastMessageAt: entry.messageAt,
      lastInboundAt: entry.messageAt,
      lastMessagePreview: preview,
    },
    select: { id: true, contactPhone: true, contactWaUserId: true, contactUsername: true, contactName: true },
  });

  // Fill contact details we did not have yet (never overwrite what staff may have corrected).
  const fill: Prisma.ConversationUpdateInput = {};
  if (!conversation.contactPhone && contact.phone) fill.contactPhone = contact.phone;
  if (!conversation.contactWaUserId && contact.waUserId) fill.contactWaUserId = contact.waUserId;
  if (!conversation.contactUsername && contact.username) fill.contactUsername = contact.username;
  if (!conversation.contactName && contact.name) fill.contactName = contact.name;
  if (Object.keys(fill).length > 0) await tx.conversation.update({ where: { id: conversation.id }, data: fill });

  const message = await tx.conversationMessage.create({
    data: {
      conversationId: conversation.id,
      channel: entry.channel,
      endpointId: params.endpointId,
      externalMessageId: entry.externalMessageId,
      direction: "INBOUND",
      type: entry.type,
      status: "RECEIVED",
      body: entry.body,
      details: entry.details,
      providerMediaId: entry.providerMediaId ?? null,
      mimeType: entry.mimeType ?? null,
      messageAt: entry.messageAt,
    },
    select: { id: true },
  });

  // Inbox reply time: a WhatsApp message from the student starts the clock (if not running).
  if (isWhatsApp) await startReplyClock(tx, conversation.id, params.branchId, entry.messageAt);

  return message.id;
}

function labelFor(entry: ConversationEntryInput): string {
  if (entry.type === "FORM_SUBMISSION") return entry.channel === "INSTAGRAM_LEAD" ? "Instagram form submitted" : "Facebook form submitted";
  return `[${entry.type.toLowerCase()}]`;
}
