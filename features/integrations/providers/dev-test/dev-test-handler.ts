import "server-only";

import { z } from "zod";

import { bsuidSchema } from "../meta/wa-identity";

import type { InboundEventHandler } from "../../core/types";

/**
 * DEV ONLY. Simulates WhatsApp, Lead Ads and IVR events so the whole pipeline (storage,
 * routing, intake, assignment, conversation) can be tested without real provider accounts.
 * The webhook route refuses these events in production.
 */
export const devTestPayloadSchema = z
  .object({
    eventId: z.string().trim().min(1).max(100),
    provider: z.enum(["META_WHATSAPP", "META_LEAD_ADS", "SUKAM_IVR"]),
    // providerEndpointId of an integration (WhatsApp Phone Number ID / Form ID / Sukam app GUID).
    endpointId: z.string().trim().min(1).max(255),
    // Optional only for a WhatsApp username-only sender (then waUserId is required).
    phone: z.string().trim().min(1).max(32).optional(),
    waUserId: bsuidSchema.optional(),
    username: z.string().trim().max(100).optional(),
    name: z.string().trim().max(100).optional(),
    text: z.string().trim().max(1000).optional(),
    platform: z.enum(["facebook", "instagram"]).optional(),
  })
  .strict()
  .refine((payload) => Boolean(payload.phone) || (payload.provider === "META_WHATSAPP" && Boolean(payload.waUserId)), {
    message: "phone is required (WhatsApp may use waUserId instead).",
  });

export type DevTestPayload = z.infer<typeof devTestPayloadSchema>;

export const devTestHandler: InboundEventHandler = {
  route(event) {
    const parsed = devTestPayloadSchema.safeParse(event.payload);
    return parsed.success ? { provider: parsed.data.provider, providerEndpointId: parsed.data.endpointId } : null;
  },

  async normalize(event) {
    const payload = devTestPayloadSchema.parse(event.payload);
    const now = new Date();
    const base = { rawPhone: payload.phone ?? null, contactName: payload.name ?? null };

    if (payload.provider === "SUKAM_IVR") {
      return {
        action: "intake",
        input: {
          ...base,
          provider: "SUKAM_IVR",
          leadSource: "IVR",
          sourceRef: { subjectId: payload.eventId, details: { test: true } },
          conversationEntry: null, // IVR: no conversation entries (agreed)
        },
      };
    }

    if (payload.provider === "META_LEAD_ADS") {
      const instagram = payload.platform === "instagram";
      return {
        action: "intake",
        input: {
          ...base,
          provider: "META_LEAD_ADS",
          leadSource: instagram ? "INSTAGRAM" : "FACEBOOK",
          sourceRef: { subjectId: payload.eventId, details: { test: true, formId: payload.endpointId } },
          conversationEntry: {
            channel: instagram ? "INSTAGRAM_LEAD" : "FACEBOOK_LEAD",
            externalMessageId: `dev:${payload.eventId}`,
            type: "FORM_SUBMISSION",
            body: null,
            details: { test: true, answers: { full_name: payload.name ?? null, message: payload.text ?? null } },
            messageAt: now,
          },
        },
      };
    }

    return {
      action: "intake",
      input: {
        ...base,
        provider: "META_WHATSAPP",
        leadSource: "WHATSAPP",
        whatsapp: { userId: payload.waUserId ?? null, username: payload.username ?? null, phoneIsWhatsApp: Boolean(payload.phone) },
        sourceRef: { subjectId: payload.eventId, details: { test: true } },
        conversationEntry: {
          channel: "WHATSAPP",
          externalMessageId: `dev:${payload.eventId}`,
          type: "TEXT",
          body: payload.text ?? "(test message)",
          contactWaId: payload.phone ? payload.phone.replace(/\D/g, "") : null,
          messageAt: now,
        },
      },
    };
  },
};
