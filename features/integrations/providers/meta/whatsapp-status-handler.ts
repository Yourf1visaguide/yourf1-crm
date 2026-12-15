import { publishInboxChange } from "@/features/conversations/server/inbox-realtime";
import { confirmWhatsAppAcceptance } from "@/features/messaging/whatsapp-acceptance";
import "server-only";

import { prisma } from "@/lib/prisma";
import type { MessageStatus } from "@/prisma/generated/prisma/enums";

import type { InboundEventHandler } from "../../core/types";
import { explainMetaError } from "./meta-error-explain";
import { storedWhatsAppStatusEventSchema, type WhatsAppStatus } from "./meta-webhook-schema";

// A status can arrive before the send call has saved Meta's message id. Retry a few times
// (1, 5, 15 min) through the normal event queue; after that it is for a message we did not send.
const MAX_ATTEMPTS_FOR_UNKNOWN_MESSAGE = 4;

type Transition = { to: MessageStatus; from: MessageStatus[]; timeField: "sentAt" | "deliveredAt" | "readAt" | "failedAt" };

/**
 * Statuses only move forward: a late "delivered" never overwrites "read".
 * "failed" can follow pending/sent (Meta accepted it, then could not deliver).
 */
export const STATUS_TRANSITIONS: Record<WhatsAppStatus["status"], Transition> = {
  sent: { to: "SENT", from: ["PENDING"], timeField: "sentAt" },
  delivered: { to: "DELIVERED", from: ["PENDING", "SENT"], timeField: "deliveredAt" },
  read: { to: "READ", from: ["PENDING", "SENT", "DELIVERED"], timeField: "readAt" },
  failed: { to: "FAILED", from: ["PENDING", "SENT"], timeField: "failedAt" },
};

/** Delivery status (sent/delivered/read/failed) of a WhatsApp message we sent. */
export const whatsappStatusHandler: InboundEventHandler = {
  // The message row keeps the result; the event itself is not needed afterwards.
  discardWhenHandled: true,
  discardWhenIgnored: true,

  route(event) {
    const parsed = storedWhatsAppStatusEventSchema.safeParse(event.payload);
    return parsed.success ? { provider: "META_WHATSAPP", providerEndpointId: parsed.data.phoneNumberId } : null;
  },

  async normalize(event, { endpoint }) {
    const { status } = storedWhatsAppStatusEventSchema.parse(event.payload);

    const callback = status.biz_opaque_callback_data?.match(/^([A-Za-z0-9_-]{1,64}):([a-f0-9-]{36})$/);
    if (callback) await confirmWhatsAppAcceptance(callback[1], callback[2], endpoint.id, status.id, new Date(Number(status.timestamp) * 1000));
    const message = await prisma.conversationMessage.findUnique({
      where: { channel_externalMessageId: { channel: "WHATSAPP", externalMessageId: status.id } },
      select: { id: true, conversationId: true, direction: true, endpointId: true },
    });

    if (!message || message.endpointId !== endpoint.id || message.direction !== "OUTBOUND") {
      if (event.attempts < MAX_ATTEMPTS_FOR_UNKNOWN_MESSAGE) throw new Error("Message not saved yet; retrying status.");
      return { action: "ignore", reason: "Status for a message not sent from the CRM." };
    }

    const transition = STATUS_TRANSITIONS[status.status];
    const at = new Date(Number(status.timestamp) * 1000);
    const failure = status.status === "failed" ? explainMetaError({ error: status.errors?.[0] }, null) : null;

    // Atomic forward-only move: only rows still in an earlier status change.
    const changed = await prisma.conversationMessage.updateMany({
      where: { id: message.id, status: { in: transition.from } },
      data: {
        status: transition.to,
        [transition.timeField]: at,
        ...(failure ? { failureCode: failure.code, failureReason: failure.summary } : {}),
      },
    });

    // Keep the timestamp even when the status itself was already further along
    // (e.g. "delivered" arriving after "read").
    const timestamp = await prisma.conversationMessage.updateMany({
      where: { id: message.id, [transition.timeField]: null },
      data: { [transition.timeField]: at },
    });

    if (changed.count || timestamp.count) await publishInboxChange({ conversationId: message.conversationId }, "messages");
    return { action: "handled" };
  },
};
