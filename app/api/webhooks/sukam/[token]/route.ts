import { after } from "next/server";

import { saveInboundEvents } from "@/features/integrations/core/inbound-event-store";
import { getIntegrationSecret } from "@/features/integrations/core/integration-env";
import { processInboundEvents } from "@/features/integrations/core/processor";
import { rateLimit } from "@/features/integrations/core/rate-limit";
import {
  WebhookRejection,
  clientIp,
  readRawBody,
  safeEqual,
  sha256Hex,
  webhookResponse,
} from "@/features/integrations/core/webhook-security";
import type { StoredSukamEvent } from "@/features/integrations/providers/sukam-ivr/sukam-handler";
import { parseSukamHookBody } from "@/features/integrations/providers/sukam-ivr/sukam-hook";

type RouteContext = { params: Promise<{ token: string }> };

// Sukam's webhook bodies are tiny form posts.
const MAX_BODY_BYTES = 16 * 1024;

/**
 * Sukam IVR event hook. Configure in Sukam profile as:
 *   https://<domain>/api/webhooks/sukam/<secret token>
 *
 * Sukam's hook has no signature or secret (documented), so:
 *  1. the URL carries a long random token; only its SHA-256 is in env (SUKAM_WEBHOOK_TOKEN_HASH);
 *  2. the hook is only a trigger: the call is confirmed via Sukam's API (verify-by-fetch);
 *  3. nothing from the hook body is trusted except the app id and call id.
 * Accepts JSON or form data (format differs between Sukam servers). Sukam expects "OK" with 200.
 */
export async function POST(request: Request, { params }: RouteContext) {
  const tokenHash = getIntegrationSecret("SUKAM_WEBHOOK_TOKEN_HASH");
  if (!tokenHash) return webhookResponse(503);

  if (!rateLimit(`sukam:${clientIp(request)}`, 300, 60_000)) return webhookResponse(429);

  const { token } = await params;
  // Wrong token looks exactly like a missing route.
  if (!token || token.length > 200 || !safeEqual(sha256Hex(token), tokenHash.toLowerCase())) {
    return webhookResponse(404);
  }

  try {
    const contentType = request.headers.get("content-type");
    const raw = (await readRawBody(request, MAX_BODY_BYTES)).toString("utf8");
    const hook = parseSukamHookBody(contentType, raw);

    if (hook.kind === "ignore") return webhookResponse(200, "OK");
    if (hook.kind === "unknown") {
      // Field NAMES only (never values / phone numbers), so the format can be adapted.
      console.warn(`[integrations] sukam hook: unrecognised body (${contentType ?? "no content-type"}), fields: ${hook.fields.join(", ") || "(none)"}`);
      return webhookResponse(200, "OK");
    }

    // No phone number stored from the unauthenticated hook; Sukam's API is the source of truth.
    const payload: StoredSukamEvent = { app: hook.app, uid: hook.uid, origin: "hook" };
    const ids = await saveInboundEvents([
      { source: "SUKAM", dedupeKey: `call:${hook.uid}`, subjectId: hook.uid, eventType: "call.ended", payload },
    ]);

    if (ids.length > 0) after(() => processInboundEvents(ids));

    return webhookResponse(200, "OK");
  } catch (error) {
    if (error instanceof WebhookRejection) return webhookResponse(error.status);
    console.error("[integrations] sukam webhook error:", error instanceof Error ? error.message : error);
    return webhookResponse(500);
  }
}
