import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import type { MessageType } from "@/prisma/generated/prisma/enums";

import type { InboundEventHandler } from "../../core/types";
import { storedWhatsAppEventSchema, type WhatsAppMessage } from "./meta-webhook-schema";

// Not a customer message: nothing to add to a conversation, never a reason to create a lead.
const IGNORED_TYPES = new Set(["reaction", "system", "request_welcome", "ephemeral"]);

/**
 * Incoming WhatsApp message (Meta Cloud API).
 * New number -> lead (source WHATSAPP) + conversation; known number -> conversation only.
 * Media is not downloaded here: the media id is kept and fetched later by the inbox.
 */
export const whatsappMessageHandler: InboundEventHandler = {
  route(event) {
    const parsed = storedWhatsAppEventSchema.safeParse(event.payload);
    return parsed.success ? { provider: "META_WHATSAPP", providerEndpointId: parsed.data.phoneNumberId } : null;
  },

  async normalize(event) {
    const { message, contactName, contactUsername } = storedWhatsAppEventSchema.parse(event.payload);

    if (IGNORED_TYPES.has(message.type)) {
      return { action: "ignore", reason: `WhatsApp ${message.type} event.` };
    }

    const content = describeMessage(message);

    return {
      action: "intake",
      input: {
        provider: "META_WHATSAPP",
        leadSource: "WHATSAPP",
        // wa_id is the full international number without "+". Absent for a username-only
        // sender: the lead is then created without a number (telecaller replies on WhatsApp).
        rawPhone: message.from ? `+${message.from}` : null,
        whatsapp: {
          userId: message.from_user_id ?? null,
          username: contactUsername,
          phoneIsWhatsApp: Boolean(message.from),
        },
        contactName,
        sourceRef: {
          subjectId: message.id,
          // Click-to-WhatsApp ad attribution, when the chat started from an ad.
          details: message.referral ? { referral: message.referral } : undefined,
        },
        conversationEntry: {
          channel: "WHATSAPP",
          externalMessageId: message.id,
          type: content.type,
          body: content.body,
          details: content.details,
          providerMediaId: content.media?.id ?? null,
          mimeType: content.media?.mime_type ?? null,
          contactWaId: message.from ?? null,
          messageAt: new Date(Number(message.timestamp) * 1000),
        },
      },
    };
  },
};

type Content = {
  type: MessageType;
  body: string | null;
  details?: Prisma.InputJsonValue;
  media?: { id: string; mime_type?: string };
};

function describeMessage(message: WhatsAppMessage): Content {
  const replyTo = message.context?.id ? { replyTo: message.context.id } : {};
  const referral = message.referral ? { referral: message.referral } : {};
  const extras = { ...replyTo, ...referral };
  const details = Object.keys(extras).length > 0 ? extras : undefined;

  switch (message.type) {
    case "text":
      return { type: "TEXT", body: message.text?.body ?? null, details };
    case "image":
    case "sticker": {
      const media = message.image ?? message.sticker;
      return { type: "IMAGE", body: media?.caption ?? null, media, details };
    }
    case "video":
      return { type: "VIDEO", body: message.video?.caption ?? null, media: message.video, details };
    case "audio":
      return { type: "AUDIO", body: null, media: message.audio, details };
    case "document":
      return {
        type: "DOCUMENT",
        body: message.document?.caption ?? null,
        media: message.document,
        details: { ...extras, fileName: message.document?.filename ?? null },
      };
    case "location": {
      const location = message.location;
      return {
        type: "LOCATION",
        body: [location?.name, location?.address].filter(Boolean).join(", ") || "Shared a location",
        details: { ...extras, latitude: location?.latitude ?? null, longitude: location?.longitude ?? null },
      };
    }
    case "interactive": {
      const reply = message.interactive?.button_reply ?? message.interactive?.list_reply;
      return { type: "INTERACTIVE", body: reply?.title ?? null, details: { ...extras, replyId: reply?.id ?? null } };
    }
    case "button":
      return { type: "INTERACTIVE", body: message.button?.text ?? null, details };
    case "unsupported": {
      // View-once photo, poll, disappearing message...: Meta sends only the reason, and the
      // content can never be fetched later, so the reason is what we keep.
      const reason = message.errors?.[0];
      return {
        type: "OTHER",
        body: `[Unsupported message${reason?.title ? `: ${reason.title}` : ""}]`,
        details: { ...extras, unsupported: { code: reason?.code ?? null, details: reason?.error_data?.details ?? null } },
      };
    }
    default:
      // contacts, order, unsupported...: keep a visible marker so staff know something arrived.
      return { type: "OTHER", body: `[${message.type} message]`, details };
  }
}
