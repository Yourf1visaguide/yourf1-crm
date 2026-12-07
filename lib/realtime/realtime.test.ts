import { describe, expect, it } from "vitest";

import { isPublishableEvent } from "./events";
import { canSeePresence, presenceRooms } from "./presence";
import { createTicket, validSecret, verifyTicket } from "./ticket";

const SECRET = "x".repeat(32);
const identity = { sub: "user_1", admin: false, branches: ["b1"] };

describe("connection ticket", () => {
  it("a genuine ticket verifies and carries the identity", () => {
    const payload = verifyTicket(createTicket(identity, SECRET), SECRET);
    expect(payload?.sub).toBe("user_1");
    expect(payload?.branches).toEqual(["b1"]);
    expect(payload?.jti).toBeTruthy();
  });

  it("expires after 60 seconds", () => {
    const now = Date.now();
    const ticket = createTicket(identity, SECRET, now);
    expect(verifyTicket(ticket, SECRET, now + 59_000)).not.toBeNull();
    expect(verifyTicket(ticket, SECRET, now + 61_000)).toBeNull();
  });

  it("rejects another secret, a changed payload and junk", () => {
    const ticket = createTicket(identity, SECRET);
    expect(verifyTicket(ticket, "y".repeat(32))).toBeNull();
    const [data, signature] = ticket.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(data, "base64url").toString()), admin: true })).toString("base64url");
    expect(verifyTicket(`${forged}.${signature}`, SECRET)).toBeNull();
    expect(verifyTicket("abc", SECRET)).toBeNull();
    expect(verifyTicket(null, SECRET)).toBeNull();
    expect(verifyTicket(`${ticket}.extra`, SECRET)).toBeNull();
  });

  it("every ticket is unique (single use is enforced by the server)", () => {
    const a = verifyTicket(createTicket(identity, SECRET), SECRET);
    const b = verifyTicket(createTicket(identity, SECRET), SECRET);
    expect(a?.jti).not.toBe(b?.jti);
  });

  it("needs a long secret", () => {
    expect(validSecret("short")).toBe(false);
    expect(validSecret(undefined)).toBe(false);
    expect(validSecret(SECRET)).toBe(true);
  });
});

describe("who sees whom online", () => {
  const admin = { admin: true, branches: [] };
  const a1 = { admin: false, branches: ["b1"] };
  const a2 = { admin: false, branches: ["b1", "b2"] };
  const other = { admin: false, branches: ["b3"] };

  it("same branch, or Admin either way", () => {
    expect(canSeePresence(a1, a2)).toBe(true);
    expect(canSeePresence(a1, other)).toBe(false);
    expect(canSeePresence(admin, other)).toBe(true);
    expect(canSeePresence(other, admin)).toBe(true);
  });

  it("rooms deliver presence only to people allowed to see it", () => {
    const heard = (listener: typeof a1, speaker: typeof a1) => presenceRooms(speaker).announceTo.some((room) => presenceRooms(listener).listen.includes(room));
    expect(heard(a2, a1)).toBe(true);
    expect(heard(other, a1)).toBe(false);
    expect(heard(admin, other)).toBe(true);
    expect(heard(other, admin)).toBe(true);
  });
});

describe("events Next.js may publish", () => {
  it("only chat doorbells, never presence", () => {
    expect(isPublishableEvent("chat:message")).toBe(true);
    expect(isPublishableEvent("presence")).toBe(false);
    expect(isPublishableEvent("anything")).toBe(false);
  });
});
