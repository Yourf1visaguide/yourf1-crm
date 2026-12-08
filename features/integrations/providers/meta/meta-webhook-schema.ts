import "server-only";

import { z } from "zod";

import { bsuidSchema, waIdSchema } from "./wa-identity";

/**
 * Meta webhook payload shapes (WhatsApp Cloud API; Lead Ads in Phase 2).
 * Only the fields we use are kept (zod strips the rest), every string is length-capped,
 * so what we store is small and predictable. Parsed only AFTER the signature check.
 */

// Envelope shared by every Meta webhook object ("whatsapp_business_account", "page").
export const metaEnvelopeSchema = z.object({
  object: z.string().max(100),
  entry: z
    .array(
      z.object({
        id: z.string().max(100),
        changes: z.array(z.object({ field: z.string().max(100), value: z.unknown() })).max(100),
      }),
    )
    .max(100),
});

// ---- WhatsApp ("whatsapp_business_account" / field "messages") ----

const mediaSchema = z.object({
  id: z.string().min(1).max(200), // media id: downloadable later via the Graph API
  mime_type: z.string().max(100).optional(),
  sha256: z.string().max(100).optional(),
  caption: z.string().max(4096).optional(),
  filename: z.string().max(255).optional(),
});

const replySchema = z.object({
  id: z.string().max(256),
  title: z.string().max(256),
  description: z.string().max(1000).optional(),
});

// Meta error entry: on a failed status, and on an "unsupported" inbound message (the reason is
// all we get; the content cannot be fetched later).
const metaErrorSchema = z.object({
  code: z.number().int(),
  title: z.string().max(500).optional(),
  message: z.string().max(1000).optional(),
  error_data: z.object({ details: z.string().max(2000).optional() }).optional(),
});

export const whatsappMessageSchema = z
  .object({
  // Customer's number (international digits, no "+"). ABSENT for a username-only sender.
  from: waIdSchema.optional(),
  // Business-scoped user id: present for username senders (and increasingly for everyone).
  from_user_id: bsuidSchema.optional(),
  from_parent_user_id: bsuidSchema.optional(),
  id: z.string().min(1).max(200), // wamid
  timestamp: z.string().regex(/^\d{1,12}$/), // unix seconds
  type: z.string().max(40),
  text: z.object({ body: z.string().max(4096) }).optional(),
  image: mediaSchema.optional(),
  video: mediaSchema.optional(),
  audio: mediaSchema.optional(),
  document: mediaSchema.optional(),
  sticker: mediaSchema.optional(),
  location: z
    .object({
      latitude: z.number(),
      longitude: z.number(),
      name: z.string().max(500).optional(),
      address: z.string().max(1000).optional(),
    })
    .optional(),
  interactive: z
    .object({
      type: z.string().max(40),
      button_reply: replySchema.optional(),
      list_reply: replySchema.optional(),
    })
    .optional(),
  button: z.object({ text: z.string().max(256), payload: z.string().max(1000).optional() }).optional(),
  // Reply to an earlier message.
  context: z.object({ id: z.string().max(200).optional() }).optional(),
  // Click-to-WhatsApp ad that started the chat: useful, non-personal attribution.
  referral: z
    .object({
      source_url: z.string().max(2000).optional(),
      source_id: z.string().max(200).optional(),
      source_type: z.string().max(50).optional(),
      headline: z.string().max(500).optional(),
      ctwa_clid: z.string().max(500).optional(),
    })
    .optional(),
  errors: z.array(metaErrorSchema).max(10).optional(),
  })
  // Without a number or a user id there is nobody to link the message to.
  .refine((message) => Boolean(message.from || message.from_user_id), "Message has no sender identity.");

export type WhatsAppMessage = z.infer<typeof whatsappMessageSchema>;

// Delivery status of a message WE sent (sent -> delivered -> read, or failed).
export const whatsappStatusSchema = z.object({
  biz_opaque_callback_data: z.string().max(512).optional(),
  id: z.string().min(1).max(200), // wamid of our outbound message
  status: z.enum(["sent", "delivered", "read", "failed"]),
  timestamp: z.string().regex(/^\d{1,12}$/),
  errors: z.array(metaErrorSchema).max(10).optional(),
});

export type WhatsAppStatus = z.infer<typeof whatsappStatusSchema>;

/** What we store per status event (InboundEvent.payload). No personal data. */
export const storedWhatsAppStatusEventSchema = z.object({
  phoneNumberId: z.string(),
  status: whatsappStatusSchema,
});

export type StoredWhatsAppStatusEvent = z.infer<typeof storedWhatsAppStatusEventSchema>;

export const whatsappChangeValueSchema = z.object({
  messaging_product: z.literal("whatsapp"),
  metadata: z.object({
    phone_number_id: z.string().min(1).max(100),
    display_phone_number: z.string().max(30).optional(),
  }),
  contacts: z
    .array(
      z.object({
        wa_id: z.string().max(20).optional(), // absent for a username-only sender
        user_id: z.string().max(100).optional(),
        profile: z.object({ name: z.string().max(256).optional(), username: z.string().max(100).optional() }).optional(),
      }),
    )
    .max(100)
    .optional(),
  // Validated one by one so a single odd message does not drop the whole batch.
  messages: z.array(z.unknown()).max(100).optional(),
  statuses: z.array(z.unknown()).max(1000).optional(),
});

// ---- Lead Ads ("page" / field "leadgen"): ids only, answers are fetched from the Graph API ----

const numericId = z.string().regex(/^\d{1,30}$/);

export const leadgenChangeValueSchema = z.object({
  leadgen_id: numericId,
  form_id: numericId,
  page_id: numericId,
  ad_id: numericId.optional(),
  adgroup_id: numericId.optional(),
  created_time: z.number().int().optional(),
});

/** What we store per Lead Ads event (InboundEvent.payload). No personal data. */
export const storedLeadgenEventSchema = z.object({
  leadgenId: numericId,
  formId: numericId,
  pageId: numericId,
  adId: numericId.nullable(),
  createdTime: z.number().int().nullable(),
});

export type StoredLeadgenEvent = z.infer<typeof storedLeadgenEventSchema>;

/** What we store per WhatsApp message event (InboundEvent.payload). */
export const storedWhatsAppEventSchema = z.object({
  phoneNumberId: z.string(),
  wabaId: z.string(),
  contactName: z.string().nullable(),
  contactUsername: z.string().nullable().default(null),
  message: whatsappMessageSchema,
});

export type StoredWhatsAppEvent = z.infer<typeof storedWhatsAppEventSchema>;
