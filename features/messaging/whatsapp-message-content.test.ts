import { describe, expect, it } from "vitest";

import { buildWhatsAppPayload, contentFileIds, contentPreview, isFreeForm, whatsappContentSchema } from "./whatsapp-message-content";

describe("whatsappContentSchema (Meta limits)", () => {
  it("accepts a normal text and rejects empty / too long", () => {
    expect(whatsappContentSchema.safeParse({ type: "text", text: "Hello" }).success).toBe(true);
    expect(whatsappContentSchema.safeParse({ type: "text", text: "   " }).success).toBe(false);
    expect(whatsappContentSchema.safeParse({ type: "text", text: "x".repeat(4097) }).success).toBe(false);
  });

  it("limits reply buttons to 3, titles to 20 chars, unique ids", () => {
    const button = (id: string, title = "Yes") => ({ id, title });
    expect(whatsappContentSchema.safeParse({ type: "buttons", body: "Pick", buttons: [button("a"), button("b"), button("c"), button("d")] }).success).toBe(false);
    expect(whatsappContentSchema.safeParse({ type: "buttons", body: "Pick", buttons: [button("a", "x".repeat(21))] }).success).toBe(false);
    expect(whatsappContentSchema.safeParse({ type: "buttons", body: "Pick", buttons: [button("a"), button("a")] }).success).toBe(false);
  });

  it("validates template names, language and variables", () => {
    expect(whatsappContentSchema.safeParse({ type: "template", name: "payment_reminder", language: "en", bodyParams: ["Asha"] }).success).toBe(true);
    expect(whatsappContentSchema.safeParse({ type: "template", name: "Payment Reminder", language: "en" }).success).toBe(false);
    expect(whatsappContentSchema.safeParse({ type: "template", name: "ok", language: "english" }).success).toBe(false);
    // Meta rejects new lines / tabs in template variables.
    expect(whatsappContentSchema.safeParse({ type: "template", name: "ok", language: "en", bodyParams: ["line1\nline2"] }).success).toBe(false);
  });
});

describe("buildWhatsAppPayload", () => {
  it("builds a text reply with context", () => {
    expect(buildWhatsAppPayload({ type: "text", text: "Hi" }, {}, "wamid.IN1")).toEqual({
      context: { message_id: "wamid.IN1" },
      type: "text",
      text: { body: "Hi", preview_url: false },
    });
  });

  it("builds a document message from an uploaded media id", () => {
    const content = { type: "media" as const, kind: "document" as const, fileId: "file1", caption: "Invoice", fileName: "invoice.pdf" };
    expect(contentFileIds(content)).toEqual(["file1"]);
    expect(buildWhatsAppPayload(content, { file1: "META_MEDIA_1" }, null)).toEqual({
      type: "document",
      document: { id: "META_MEDIA_1", caption: "Invoice", filename: "invoice.pdf" },
    });
  });

  it("builds a template with header, body and button parameters", () => {
    const payload = buildWhatsAppPayload(
      {
        type: "template",
        name: "exam_booking",
        language: "en",
        header: { type: "text", text: "IELTS" },
        bodyParams: ["Asha", "12 Dec"],
        buttons: [{ index: 0, subType: "url", param: "abc123" }],
      },
      {},
      null,
    );
    expect(payload).toEqual({
      type: "template",
      template: {
        name: "exam_booking",
        language: { code: "en" },
        components: [
          { type: "header", parameters: [{ type: "text", text: "IELTS" }] },
          { type: "body", parameters: [{ type: "text", text: "Asha" }, { type: "text", text: "12 Dec" }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "abc123" }] },
        ],
      },
    });
  });

  it("fails loudly if media was not uploaded", () => {
    expect(() => buildWhatsAppPayload({ type: "media", kind: "image", fileId: "missing" }, {}, null)).toThrow();
  });
});

describe("24-hour rule helpers", () => {
  it("only templates are allowed outside the window", () => {
    expect(isFreeForm({ type: "text", text: "Hi" })).toBe(true);
    expect(isFreeForm({ type: "template", name: "x", language: "en" })).toBe(false);
    expect(contentPreview({ type: "template", name: "payment_reminder", language: "en" })).toBe("[Template: payment_reminder]");
  });
});
