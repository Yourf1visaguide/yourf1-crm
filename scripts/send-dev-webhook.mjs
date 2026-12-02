// DEV ONLY: sends a signed test event to /api/webhooks/dev-test (simulates WhatsApp / Lead Ads / IVR).
//
// Usage (reads DEV_WEBHOOK_SECRET from .env):
//   node --env-file=.env scripts/send-dev-webhook.mjs <provider> <endpointId> <phone> [name] [text]
//     provider:   whatsapp | facebook | instagram | ivr
//     endpointId: providerEndpointId of an integration (WhatsApp Phone Number ID / Form ID / Sukam GUID)
//
// WhatsApp username-only sender (no phone number, only a user id like IN.1234567890):
//   node --env-file=.env scripts/send-dev-webhook.mjs whatsapp-username <endpointId> <waUserId> [name] [text]
//
// Options (env): DEV_WEBHOOK_URL (default http://localhost:3000/api/webhooks/dev-test),
//                EVENT_ID (reuse an id to test duplicate delivery).
import { createHmac, randomUUID } from "node:crypto";

const [kind, endpointId, phoneOrUserId, name, text] = process.argv.slice(2);
const providers = {
  whatsapp: "META_WHATSAPP",
  "whatsapp-username": "META_WHATSAPP",
  facebook: "META_LEAD_ADS",
  instagram: "META_LEAD_ADS",
  ivr: "SUKAM_IVR",
};

if (!providers[kind] || !endpointId || !phoneOrUserId) {
  console.error("Usage: node --env-file=.env scripts/send-dev-webhook.mjs <whatsapp|whatsapp-username|facebook|instagram|ivr> <endpointId> <phone|waUserId> [name] [text]");
  process.exit(1);
}

const usernameOnly = kind === "whatsapp-username";

const secret = process.env.DEV_WEBHOOK_SECRET;
if (!secret) {
  console.error("DEV_WEBHOOK_SECRET is not set in .env");
  process.exit(1);
}

const payload = {
  eventId: process.env.EVENT_ID ?? randomUUID(),
  provider: providers[kind],
  endpointId,
  ...(usernameOnly ? { waUserId: phoneOrUserId, username: (name ?? "test_user").toLowerCase().replace(/\W+/g, "_") } : { phone: phoneOrUserId }),
  ...(name ? { name } : {}),
  ...(text ? { text } : {}),
  ...(kind === "instagram" ? { platform: "instagram" } : kind === "facebook" ? { platform: "facebook" } : {}),
};

const body = JSON.stringify(payload);
const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
const url = process.env.DEV_WEBHOOK_URL ?? "http://localhost:3000/api/webhooks/dev-test";

const response = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Signature-256": signature },
  body,
});

console.log(`${response.status} ${await response.text()}  (eventId ${payload.eventId})`);
