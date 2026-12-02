import { after } from "next/server";

import { saveInboundEvents } from "@/features/integrations/core/inbound-event-store";
import { getIntegrationSecret } from "@/features/integrations/core/integration-env";
import { processInboundEvents } from "@/features/integrations/core/processor";
import { rateLimit } from "@/features/integrations/core/rate-limit";
import {
  WebhookRejection,
  clientIp,
  readRawBody,
  requireContentType,
  safeEqual,
  verifyHmacSha256,
  webhookResponse,
} from "@/features/integrations/core/webhook-security";
import { splitMetaWebhook } from "@/features/integrations/providers/meta/meta-webhook";

/**
 * One callback URL for the whole Meta app (WhatsApp now, Facebook/Instagram Lead Ads in Phase 2).
 * Set in Meta App Dashboard -> Webhooks: https://<domain>/api/webhooks/meta
 */

// Subscription handshake: Meta sends hub.verify_token; echo hub.challenge only if it matches.
export async function GET(request: Request) {
  const verifyToken = getIntegrationSecret("META_VERIFY_TOKEN");
  if (!verifyToken) return webhookResponse(503);

  if (!rateLimit(`meta-verify:${clientIp(request)}`, 20, 60_000)) return webhookResponse(429);

  const params = new URL(request.url).searchParams;
  const mode = params.get("hub.mode");
  const token = params.get("hub.verify_token") ?? "";
  const challenge = params.get("hub.challenge") ?? "";

  // The challenge is echoed back, so accept only a short plain token (never reflect markup).
  if (mode !== "subscribe" || !safeEqual(token, verifyToken) || !/^[A-Za-z0-9_-]{1,100}$/.test(challenge)) {
    return webhookResponse(403);
  }

  return webhookResponse(200, challenge);
}

export async function POST(request: Request) {
  const appSecret = getIntegrationSecret("META_APP_SECRET");
  if (!appSecret) return webhookResponse(503);

  // Generous: Meta batches, and a busy number sends many messages per minute.
  if (!rateLimit(`meta:${clientIp(request)}`, 600, 60_000)) return webhookResponse(429);

  try {
    requireContentType(request, "application/json");
    const rawBody = await readRawBody(request);

    // Signature over the exact raw bytes, checked BEFORE parsing.
    if (!verifyHmacSha256(appSecret, rawBody, request.headers.get("x-hub-signature-256"))) {
      return webhookResponse(401);
    }

    let json: unknown;
    try {
      json = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return webhookResponse(400);
    }

    const split = splitMetaWebhook(json);
    // Signed by Meta but not a shape we know: acknowledge so Meta does not retry forever.
    if (!split) return webhookResponse(200, "OK");

    if (split.skipped.invalid > 0) {
      console.warn(`[integrations] meta webhook: ${split.skipped.invalid} item(s) had an unexpected shape and were skipped.`);
    }

    // If saving fails we return 500 and Meta re-delivers later (duplicates are ignored on save).
    const ids = await saveInboundEvents(split.drafts);
    if (ids.length > 0) after(() => processInboundEvents(ids));

    return webhookResponse(200, "OK");
  } catch (error) {
    if (error instanceof WebhookRejection) return webhookResponse(error.status);
    console.error("[integrations] meta webhook error:", error instanceof Error ? error.message : error);
    return webhookResponse(500);
  }
}
