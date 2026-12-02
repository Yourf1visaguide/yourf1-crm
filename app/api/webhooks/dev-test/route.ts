import { after } from "next/server";

import { saveInboundEvents } from "@/features/integrations/core/inbound-event-store";
import { getIntegrationSecret, isProduction } from "@/features/integrations/core/integration-env";
import { processInboundEvents } from "@/features/integrations/core/processor";
import { rateLimit } from "@/features/integrations/core/rate-limit";
import {
  WebhookRejection,
  clientIp,
  readRawBody,
  requireContentType,
  verifyHmacSha256,
  webhookResponse,
} from "@/features/integrations/core/webhook-security";
import { devTestPayloadSchema } from "@/features/integrations/providers/dev-test/dev-test-handler";

/**
 * DEV ONLY test webhook: signed like Meta (X-Signature-256: sha256=HMAC(DEV_WEBHOOK_SECRET, body)).
 * Runs the full pipeline without real providers. 404 in production.
 * Send events with: node --env-file=.env scripts/send-dev-webhook.mjs
 */
export async function POST(request: Request) {
  if (isProduction()) return webhookResponse(404);

  const secret = getIntegrationSecret("DEV_WEBHOOK_SECRET");
  if (!secret) return webhookResponse(503);

  if (!rateLimit(`dev-test:${clientIp(request)}`, 60, 60_000)) return webhookResponse(429);

  try {
    requireContentType(request, "application/json");
    const rawBody = await readRawBody(request);

    // Verify the signature on the exact bytes BEFORE parsing anything.
    if (!verifyHmacSha256(secret, rawBody, request.headers.get("x-signature-256"))) {
      return webhookResponse(401);
    }

    let json: unknown;
    try {
      json = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return webhookResponse(400);
    }

    const parsed = devTestPayloadSchema.safeParse(json);
    if (!parsed.success) return webhookResponse(400);

    const ids = await saveInboundEvents([
      {
        source: "DEV_TEST",
        dedupeKey: `contact:${parsed.data.eventId}`,
        subjectId: parsed.data.eventId,
        eventType: "contact",
        payload: parsed.data,
      },
    ]);

    // Reply now; process right after the response (the job tick retries anything missed).
    if (ids.length > 0) after(() => processInboundEvents(ids));

    return webhookResponse(200, ids.length > 0 ? "OK" : "DUPLICATE");
  } catch (error) {
    if (error instanceof WebhookRejection) return webhookResponse(error.status);
    console.error("[integrations] dev-test webhook error:", error instanceof Error ? error.message : error);
    return webhookResponse(500);
  }
}
