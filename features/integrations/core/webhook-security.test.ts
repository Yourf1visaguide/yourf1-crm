import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { WebhookRejection, readRawBody, safeEqual, sha256Hex, verifyHmacSha256 } from "./webhook-security";

const SECRET = "test-app-secret-1234567890";
const body = Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [] }));
const sign = (payload: Buffer, secret = SECRET) => `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;

describe("verifyHmacSha256 (Meta X-Hub-Signature-256)", () => {
  it("accepts the correct signature", () => {
    expect(verifyHmacSha256(SECRET, body, sign(body))).toBe(true);
  });

  it("rejects a signature made with another secret", () => {
    expect(verifyHmacSha256(SECRET, body, sign(body, "attacker-secret"))).toBe(false);
  });

  it("rejects a body changed after signing (one byte)", () => {
    const tampered = Buffer.from(body.toString().replace("entry", "entrx"));
    expect(verifyHmacSha256(SECRET, tampered, sign(body))).toBe(false);
  });

  it("rejects missing, unprefixed and malformed headers", () => {
    expect(verifyHmacSha256(SECRET, body, null)).toBe(false);
    expect(verifyHmacSha256(SECRET, body, sign(body).replace("sha256=", ""))).toBe(false);
    expect(verifyHmacSha256(SECRET, body, "sha256=not-hex")).toBe(false);
    expect(verifyHmacSha256(SECRET, body, "sha256=abc")).toBe(false);
  });
});

describe("safeEqual / token hash", () => {
  it("compares exactly", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });

  it("matches a URL token against its stored SHA-256 (Sukam)", () => {
    const token = "secret-url-token";
    expect(safeEqual(sha256Hex(token), sha256Hex(token))).toBe(true);
    expect(safeEqual(sha256Hex("guess"), sha256Hex(token))).toBe(false);
  });
});

describe("readRawBody size cap", () => {
  const request = (size: number, headers: Record<string, string> = {}) =>
    new Request("https://example.test/webhook", { method: "POST", body: "x".repeat(size), headers });

  it("reads a body within the limit", async () => {
    expect((await readRawBody(request(100), 1000)).length).toBe(100);
  });

  it("rejects by Content-Length before reading", async () => {
    await expect(readRawBody(request(10, { "content-length": "5000" }), 1000)).rejects.toBeInstanceOf(WebhookRejection);
  });

  it("rejects an oversized body even when Content-Length lies", async () => {
    await expect(readRawBody(request(5000, { "content-length": "10" }), 1000)).rejects.toMatchObject({ status: 413 });
  });
});
