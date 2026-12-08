import { afterEach, describe, expect, it, vi } from "vitest";
import { assertAllowed } from "@/features/integrations/core/http-client";
import { trustedBrowserWrite } from "./browser-origin";
import { readBytes, readJson } from "./read-body";

const origin = "https://crm.example.test";
const request = (body: string, type = "application/json", source = origin) => new Request(origin, {
  method: "POST", body, headers: { "content-type": type, origin: source },
});
afterEach(() => vi.unstubAllEnvs());
describe("CRM HTTP boundaries", () => {
  it("accepts just the configured origin", () => {
    for (const source of [origin, "https://other.example.test", "null", origin + ":8443"]) {
      expect(trustedBrowserWrite(request("{}", "application/json", source), origin)).toBe(source === origin);
    }
    expect(trustedBrowserWrite(new Request(origin), origin)).toBe(false);
  });
  it("distinguishes malformed, unsupported, forbidden, and valid JSON", async () => {
    vi.stubEnv("BETTER_AUTH_URL", origin);
    await expect(readJson(request("{"))).rejects.toMatchObject({ status: 400 });
    await expect(readJson(request("{}", "text/plain"))).rejects.toMatchObject({ status: 415 });
    await expect(readJson(request("{}", "application/json", "https://other.example.test"))).rejects.toMatchObject({ status: 403 });
    await expect(readJson(request('{"ok":true}'))).resolves.toEqual({ ok: true });
  });
  it("cancels an oversized stream before reading the rest", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(4)); }, cancel });
    await expect(readBytes(new Response(stream), 7)).rejects.toMatchObject({ status: 413 });
    expect(cancel).toHaveBeenCalledOnce();
    expect((await readBytes(new Response(new Uint8Array(7)), 7)).byteLength).toBe(7);
  });
  it("only sends the media token to approved Meta HTTPS origins", () => {
    expect(() => assertAllowed(new URL("https://lookaside.fbsbx.com/file"), "media")).not.toThrow();
    for (const url of ["https://mycalls.sukamapps.com/file", "https://lookaside.fbsbx.com:8080/file", "http://lookaside.fbsbx.com/file"]) {
      expect(() => assertAllowed(new URL(url), "media")).toThrow();
    }
  });
});
