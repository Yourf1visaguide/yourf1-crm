import { describe, expect, it } from "vitest";

import { linkedClientIds, parseMessage } from "./message-text";
import { sendMessageSchema } from "./schemas";

const ORIGIN = "https://crm.example.in";

describe("message text", () => {
  it("keeps plain text as text", () => {
    expect(parseMessage("hello there", ORIGIN)).toEqual([{ type: "text", value: "hello there" }]);
  });

  it("finds links and strips trailing punctuation", () => {
    const parts = parseMessage("see https://example.com/a.", ORIGIN);
    expect(parts).toEqual([
      { type: "text", value: "see " },
      { type: "link", href: "https://example.com/a", label: "https://example.com/a", clientId: null, external: true },
      { type: "text", value: "." },
    ]);
  });

  it("never makes javascript: or html clickable", () => {
    const parts = parseMessage('javascript:alert(1) <img src=x onerror="x">', ORIGIN);
    expect(parts.every((part) => part.type === "text")).toBe(true);
  });

  it("our own client-profile links become client cards (relative or full)", () => {
    const parts = parseMessage(`check /clients/cmabc12345 and ${ORIGIN}/clients/cmxyz67890?lead=l1 and https://evil.com/clients/cmzzz11111`, ORIGIN);
    expect(linkedClientIds(parts)).toEqual(["cmabc12345", "cmxyz67890"]);
  });

  it("finds @mentions but not e-mail addresses", () => {
    const parts = parseMessage("ping @asha.k, mail asha@x.com", ORIGIN);
    expect(parts.filter((part) => part.type === "mention")).toEqual([{ type: "mention", handle: "asha.k" }]);
  });
});

describe("send request", () => {
  const base = { id: "3b241101-e2bb-4255-8caf-4136c566a962", toUserId: "user_2" };
  it("needs text or a file", () => {
    expect(sendMessageSchema.safeParse({ ...base, body: "   " }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ ...base, body: "hi" }).success).toBe(true);
    expect(sendMessageSchema.safeParse({ ...base, body: "", fileId: "file_1" }).success).toBe(true);
  });
  it("needs a browser-made UUID and limits length", () => {
    expect(sendMessageSchema.safeParse({ ...base, id: "123", body: "hi" }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ ...base, body: "x".repeat(4001) }).success).toBe(false);
  });
});
