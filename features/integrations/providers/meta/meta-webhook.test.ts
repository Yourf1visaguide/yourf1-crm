import { describe, expect, it } from "vitest";

import { splitMetaWebhook } from "./meta-webhook";
import { recipientFields } from "./wa-identity";

const whatsappBody = (value: Record<string, unknown>) => ({
  object: "whatsapp_business_account",
  entry: [{ id: "WABA1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "111222333" }, ...value } }] }],
});

const textMessage = (extra: Record<string, unknown>) => ({ id: "wamid.A1", timestamp: "1764000000", type: "text", text: { body: "hi" }, ...extra });

describe("splitMetaWebhook", () => {
  it("creates one event per WhatsApp message with a per-message dedupe key", () => {
    const result = splitMetaWebhook(
      whatsappBody({
        contacts: [{ wa_id: "919876543210", profile: { name: "Asha" } }],
        messages: [textMessage({ from: "919876543210" }), textMessage({ id: "wamid.A2", from: "919876543210" })],
      }),
    );
    expect(result?.drafts.map((draft) => draft.dedupeKey)).toEqual(["msg:wamid.A1", "msg:wamid.A2"]);
    expect(result?.drafts[0].payload).toMatchObject({ phoneNumberId: "111222333", contactName: "Asha" });
  });

  it("accepts a WhatsApp username-only sender (no phone, only a user id)", () => {
    const result = splitMetaWebhook(
      whatsappBody({
        contacts: [{ user_id: "IN.13491208655302741918", profile: { name: "Ravi", username: "ravi_k" } }],
        messages: [textMessage({ from_user_id: "IN.13491208655302741918" })],
      }),
    );
    expect(result?.drafts).toHaveLength(1);
    expect(result?.drafts[0].payload).toMatchObject({ contactName: "Ravi", contactUsername: "ravi_k" });
  });

  it("skips a message with neither phone nor user id", () => {
    const result = splitMetaWebhook(whatsappBody({ messages: [textMessage({})] }));
    expect(result?.drafts).toHaveLength(0);
    expect(result?.skipped.invalid).toBe(1);
  });

  it("creates one event per delivery status, keyed by message + status", () => {
    const result = splitMetaWebhook(
      whatsappBody({
        statuses: [
          { id: "wamid.OUT1", status: "delivered", timestamp: "1764000001", recipient_id: "919876543210" },
          { id: "wamid.OUT1", status: "read", timestamp: "1764000002", recipient_id: "919876543210" },
        ],
      }),
    );
    expect(result?.drafts.map((draft) => [draft.eventType, draft.dedupeKey])).toEqual([
      ["whatsapp.status", "status:wamid.OUT1:delivered"],
      ["whatsapp.status", "status:wamid.OUT1:read"],
    ]);
  });

  it("creates a Lead Ads event with ids only (no personal data)", () => {
    const result = splitMetaWebhook({
      object: "page",
      entry: [{ id: "987", changes: [{ field: "leadgen", value: { leadgen_id: "555", form_id: "123", page_id: "987", created_time: 1764000000 } }] }],
    });
    expect(result?.drafts[0]).toMatchObject({ dedupeKey: "leadgen:555", eventType: "leadgen", payload: { formId: "123", pageId: "987" } });
  });

  it("returns null for an unknown envelope and ignores unknown fields", () => {
    expect(splitMetaWebhook({ hello: "world" })).toBeNull();
    expect(splitMetaWebhook({ object: "page", entry: [{ id: "1", changes: [{ field: "feed", value: {} }] }] })?.skipped.unknownFields).toBe(1);
  });
});

describe("recipientFields (how Meta is addressed)", () => {
  it("uses `to` for a phone number, digits only", () => {
    expect(recipientFields({ phone: "+919876543210", waUserId: null })).toEqual({ recipient_type: "individual", to: "919876543210" });
  });

  it("uses `recipient` for a username-only contact", () => {
    expect(recipientFields({ phone: null, waUserId: "IN.13491208655302741918" })).toEqual({ recipient: "IN.13491208655302741918" });
  });

  it("prefers the phone, and returns null when there is nothing valid", () => {
    expect(recipientFields({ phone: "+919876543210", waUserId: "IN.1349120865" })).toMatchObject({ to: "919876543210" });
    expect(recipientFields({ phone: null, waUserId: "not-a-bsuid" })).toBeNull();
  });
});
