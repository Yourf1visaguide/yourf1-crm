import "server-only";

import type { InboundEventDraft } from "../../core/types";
import {
  leadgenChangeValueSchema,
  metaEnvelopeSchema,
  whatsappChangeValueSchema,
  whatsappMessageSchema,
  whatsappStatusSchema,
  type StoredLeadgenEvent,
  type StoredWhatsAppEvent,
  type StoredWhatsAppStatusEvent,
} from "./meta-webhook-schema";

export type MetaSplitResult = {
  drafts: InboundEventDraft[];
  // Counted, not stored (for logs/monitoring).
  skipped: { statuses: number; invalid: number; unknownFields: number };
};

/**
 * Splits ONE verified Meta webhook body into one event per item.
 * Each item gets its own dedupe key, so a batch re-sent by Meta stores nothing twice.
 *   WhatsApp message -> "msg:<wamid>"               (eventType "whatsapp.message")
 *   WhatsApp status  -> "status:<wamid>:<status>"   (eventType "whatsapp.status")
 *   Lead Ads         -> "leadgen:<id>"              (eventType "leadgen")
 */
export function splitMetaWebhook(json: unknown): MetaSplitResult | null {
  const envelope = metaEnvelopeSchema.safeParse(json);
  if (!envelope.success) return null;

  const result: MetaSplitResult = { drafts: [], skipped: { statuses: 0, invalid: 0, unknownFields: 0 } };

  for (const entry of envelope.data.entry) {
    for (const change of entry.changes) {
      if (envelope.data.object === "whatsapp_business_account" && change.field === "messages") {
        addWhatsAppMessages(entry.id, change.value, result);
      } else if (envelope.data.object === "page" && change.field === "leadgen") {
        addLeadgen(change.value, result);
      } else {
        result.skipped.unknownFields += 1;
      }
    }
  }

  return result;
}

function addLeadgen(value: unknown, result: MetaSplitResult) {
  const parsed = leadgenChangeValueSchema.safeParse(value);
  if (!parsed.success) {
    result.skipped.invalid += 1;
    return;
  }

  const payload: StoredLeadgenEvent = {
    leadgenId: parsed.data.leadgen_id,
    formId: parsed.data.form_id,
    pageId: parsed.data.page_id,
    adId: parsed.data.ad_id ?? null,
    createdTime: parsed.data.created_time ?? null,
  };

  result.drafts.push({
    source: "META",
    dedupeKey: `leadgen:${payload.leadgenId}`,
    subjectId: payload.leadgenId,
    eventType: "leadgen",
    payload,
  });
}

function addWhatsAppMessages(wabaId: string, value: unknown, result: MetaSplitResult) {
  const parsed = whatsappChangeValueSchema.safeParse(value);
  if (!parsed.success) {
    result.skipped.invalid += 1;
    return;
  }

  const { metadata, contacts = [], messages = [], statuses = [] } = parsed.data;

  // Delivery statuses of messages we sent. One event per (message, status): a re-sent batch is
  // a no-op, and sent/delivered/read each apply once.
  for (const raw of statuses) {
    const status = whatsappStatusSchema.safeParse(raw);
    if (!status.success) {
      result.skipped.statuses += 1;
      continue;
    }
    const payload: StoredWhatsAppStatusEvent = { phoneNumberId: metadata.phone_number_id, status: status.data };
    result.drafts.push({
      source: "META",
      dedupeKey: `status:${status.data.id}:${status.data.status}`,
      subjectId: status.data.id,
      eventType: "whatsapp.status",
      payload,
    });
  }

  for (const raw of messages) {
    const message = whatsappMessageSchema.safeParse(raw);
    if (!message.success) {
      result.skipped.invalid += 1;
      continue;
    }

    // The paired contacts[] entry: by number, or by user id for a username-only sender.
    const contact = contacts.find(
      (item) =>
        (message.data.from && item.wa_id === message.data.from) ||
        (message.data.from_user_id && item.user_id === message.data.from_user_id),
    );
    const payload: StoredWhatsAppEvent = {
      phoneNumberId: metadata.phone_number_id,
      wabaId,
      contactName: contact?.profile?.name ?? null,
      contactUsername: contact?.profile?.username ?? null,
      message: message.data,
    };

    result.drafts.push({
      source: "META",
      dedupeKey: `msg:${message.data.id}`,
      subjectId: message.data.id,
      eventType: "whatsapp.message",
      payload,
    });
  }
}
