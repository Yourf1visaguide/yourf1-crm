import "server-only";

import type { Prisma } from "@/prisma/generated/prisma/client";
import type {
  ConversationChannel,
  InboundEventSource,
  IntegrationProvider,
  LeadSource,
  MessageType,
} from "@/prisma/generated/prisma/enums";

/** One verified provider event, ready to store (a webhook POST may contain several). */
export type InboundEventDraft = {
  source: InboundEventSource;
  // Unique per source: the same event delivered twice is stored once.
  dedupeKey: string;
  // What it is about (call id / message id / leadgen id).
  subjectId: string;
  // Selects the handler, e.g. "whatsapp.message", "leadgen", "call.ended".
  eventType: string;
  payload: Prisma.InputJsonValue;
};

/** The stored event as handlers see it. */
export type StoredInboundEvent = {
  id: string;
  source: InboundEventSource;
  eventType: string;
  subjectId: string;
  payload: Prisma.JsonValue;
  attempts: number;
};

/** How an event names its integration (BranchIntegrationEndpoint is unique on these two). */
export type EndpointKey = {
  provider: IntegrationProvider;
  providerEndpointId: string;
};

/** The integration an event belongs to, after lookup. Never contains credentials. */
export type ResolvedEndpoint = {
  id: string;
  provider: IntegrationProvider;
  providerEndpointId: string;
  providerAccountId: string | null;
  branchId: string;
};

export type NormalizeContext = {
  endpoint: ResolvedEndpoint;
  // Decrypted only when a handler really needs to call the provider API.
  getCredentials: () => Promise<Record<string, string>>;
};

/** A conversation entry to add (WhatsApp message / Lead Ads form). IVR has none. */
export type ConversationEntryInput = {
  channel: ConversationChannel;
  externalMessageId: string;
  type: MessageType;
  body: string | null;
  details?: Prisma.InputJsonValue;
  providerMediaId?: string | null;
  mimeType?: string | null;
  // WhatsApp id (digits) of the customer, when the channel is WhatsApp.
  contactWaId?: string | null;
  messageAt: Date;
};

/** Channel-agnostic input to the lead point. Every provider produces this same shape. */
export type IntakeInput = {
  provider: IntegrationProvider;
  leadSource: LeadSource;
  // As received; intake normalizes it to E.164. NULL only for a WhatsApp username-only contact.
  rawPhone: string | null;
  // WhatsApp identity, when the event came from WhatsApp. `phoneIsWhatsApp`: the phone above is
  // the person's WhatsApp number (true for WhatsApp messages, unknown for forms / IVR).
  whatsapp?: { userId: string | null; username: string | null; phoneIsWhatsApp: boolean };
  contactName: string | null;
  // Saved on the new Client only (e.g. from a Lead Ads form).
  contactEmail?: string | null;
  // Stored on LeadSourceRef when a lead is created (no PII).
  sourceRef: { subjectId: string; details?: Prisma.InputJsonValue };
  conversationEntry: ConversationEntryInput | null;
};

export type NormalizeResult =
  | { action: "intake"; input: IntakeInput }
  | { action: "ignore"; reason: string }
  // The handler did its own work (e.g. applied a delivery status); nothing goes to intake.
  | { action: "handled"; note?: string };

/**
 * One handler per (source, eventType). Adding a channel = one handler + one registry line.
 */
export interface InboundEventHandler {
  // Delete the event row instead of keeping it as IGNORED (e.g. IVR calls from known numbers:
  // nothing is stored for them).
  discardWhenIgnored?: boolean;
  // Delete the event row once handled (e.g. delivery statuses: the message row keeps the result).
  discardWhenHandled?: boolean;
  // Which integration the event belongs to, read from the payload only (no network).
  route(event: StoredInboundEvent): EndpointKey | null;
  // Turn the event into intake data. May call the provider API with the endpoint's credentials.
  normalize(event: StoredInboundEvent, context: NormalizeContext): Promise<NormalizeResult>;
}

/**
 * An error retrying cannot fix (bad payload, invalid phone, form without phone).
 * Anything else is treated as temporary and retried with backoff.
 */
export class PermanentIntegrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentIntegrationError";
  }
}
