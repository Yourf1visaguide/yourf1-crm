import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Provider webhooks are small JSON/form payloads; anything bigger is rejected unread.
export const MAX_WEBHOOK_BODY_BYTES = 1024 * 1024;

export class WebhookRejection extends Error {
  constructor(public readonly status: 400 | 401 | 404 | 413 | 415 | 429 | 503) {
    super(`Webhook rejected (${status})`);
    this.name = "WebhookRejection";
  }
}

/**
 * Reads the raw body (needed for signature checks) with a hard size cap.
 * Checks Content-Length first, then counts real bytes, so a lying header cannot bypass the limit.
 */
export async function readRawBody(request: Request, maxBytes = MAX_WEBHOOK_BODY_BYTES): Promise<Buffer> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) throw new WebhookRejection(413);

  if (!request.body) return Buffer.alloc(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new WebhookRejection(413);
    }
    chunks.push(value);
  }

  return Buffer.concat(chunks);
}

/** Rejects anything but the expected content type (e.g. "application/json"). */
export function requireContentType(request: Request, expected: string): void {
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== expected) throw new WebhookRejection(415);
}

/** Constant-time string compare (no early exit that leaks how many characters matched). */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  // Lengths are compared after hashing so the length itself is not leaked by timing.
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash) && left.length === right.length;
}

/**
 * Verifies an HMAC-SHA256 signature header like "sha256=<hex>" (Meta's X-Hub-Signature-256)
 * against the exact raw body bytes.
 */
export function verifyHmacSha256(secret: string, rawBody: Buffer, header: string | null, prefix = "sha256="): boolean {
  if (!header || !header.startsWith(prefix)) return false;

  const received = header.slice(prefix.length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(received)) return false;

  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(received, "hex"));
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Best-effort client IP for rate limiting. Behind a proxy (Cloudflare, Nginx, Vercel) the first
 * X-Forwarded-For entry is the client; it can be spoofed if the app is reachable directly.
 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

/** Minimal response for providers. Never echoes details about why a request was rejected. */
export function webhookResponse(status: number, body = ""): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
