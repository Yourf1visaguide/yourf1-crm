// DEV ONLY: sends a Meta-format webhook signed with META_APP_SECRET to /api/webhooks/meta,
// exactly like Meta does, so the real Meta route can be tested without a Meta account.
//
// WhatsApp message:
//   node --env-file=.env scripts/send-meta-test-webhook.mjs whatsapp <phoneNumberId> <customerDigits> [name] [text]
//     customerDigits: international, no "+" (as WhatsApp sends it), e.g. 919876543210
//
// Lead Ads form submission:
//   node --env-file=.env scripts/send-meta-test-webhook.mjs leadgen <formId> <pageId>
//
// Options (env): META_WEBHOOK_URL (default http://localhost:3000/api/webhooks/meta),
//                MESSAGE_ID / LEADGEN_ID (reuse to test duplicate delivery).
import { createHmac, randomUUID } from "node:crypto";

const [kind, ...args] = process.argv.slice(2);
const secret = process.env.META_APP_SECRET;
if (!secret) {
  console.error("META_APP_SECRET is not set in .env");
  process.exit(1);
}

function whatsapp([phoneNumberId, from, name, text]) {
  if (!phoneNumberId || !/^\d{6,15}$/.test(from ?? "")) {
    console.error("Usage: ... whatsapp <phoneNumberId> <customerDigits> [name] [text]");
    process.exit(1);
  }
  const id = process.env.MESSAGE_ID ?? `wamid.TEST${randomUUID().replaceAll("-", "")}`;
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "TEST_WABA_ID",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "10000000000", phone_number_id: phoneNumberId },
              contacts: [{ wa_id: from, profile: { name: name || "Test Customer" } }],
              messages: [
                { from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text || "Hello from test" } },
              ],
            },
          },
        ],
      },
    ],
  };
}

// Lead Ads: only ids are sent; the app fetches answers from the Graph API.
// For local tests, give the form integration the token DEV_TEST_TOKEN (dev only) to get a fake lead.
function leadgen([formId, pageId]) {
  if (!/^\d+$/.test(formId ?? "") || !/^\d+$/.test(pageId ?? "")) {
    console.error("Usage: ... leadgen <formId digits> <pageId digits>");
    process.exit(1);
  }
  const leadgenId = process.env.LEADGEN_ID ?? String(Date.now()) + String(Math.floor(Math.random() * 1000));
  return {
    object: "page",
    entry: [
      {
        id: pageId,
        time: Math.floor(Date.now() / 1000),
        changes: [
          {
            field: "leadgen",
            value: { leadgen_id: leadgenId, form_id: formId, page_id: pageId, created_time: Math.floor(Date.now() / 1000) },
          },
        ],
      },
    ],
  };
}

const builders = { whatsapp, leadgen };
if (!builders[kind]) {
  console.error(`Unknown kind "${kind}". Use: ${Object.keys(builders).join(", ")}`);
  process.exit(1);
}

const body = JSON.stringify(builders[kind](args));
const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
const url = process.env.META_WEBHOOK_URL ?? "http://localhost:3000/api/webhooks/meta";

const response = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Hub-Signature-256": signature },
  body,
});
console.log(`${response.status} ${await response.text()}`);
