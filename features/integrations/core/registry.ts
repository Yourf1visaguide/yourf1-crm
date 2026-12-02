import "server-only";

import type { InboundEventSource } from "@/prisma/generated/prisma/enums";

import { devTestHandler } from "../providers/dev-test/dev-test-handler";
import { leadAdsHandler } from "../providers/meta/lead-ads-handler";
import { whatsappMessageHandler } from "../providers/meta/whatsapp-handler";
import { whatsappStatusHandler } from "../providers/meta/whatsapp-status-handler";
import { sukamCallHandler } from "../providers/sukam-ivr/sukam-handler";
import type { InboundEventHandler } from "./types";

/**
 * The only place a channel is registered: "<source>:<eventType>" -> handler.
 * New channel = write a handler + add one line here (+ its webhook route).
 */
const HANDLERS: Partial<Record<`${InboundEventSource}:${string}`, InboundEventHandler>> = {
  "DEV_TEST:contact": devTestHandler,
  "META:whatsapp.message": whatsappMessageHandler,
  "META:whatsapp.status": whatsappStatusHandler,
  "META:leadgen": leadAdsHandler,
  "SUKAM:call.ended": sukamCallHandler,
};

export function getInboundEventHandler(source: InboundEventSource, eventType: string): InboundEventHandler | null {
  return HANDLERS[`${source}:${eventType}`] ?? null;
}
