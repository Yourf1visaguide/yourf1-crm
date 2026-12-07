/**
 * Connection ticket: a short-lived, signed, single-use pass to open a real-time connection.
 *
 * Why a ticket (the same idea as Slack's rtm.connect):
 *  - The browser asks Next.js for a ticket. Next.js checks the normal sign-in session.
 *  - The browser connects to the real-time server with the ticket. That server only checks the
 *    signature: it needs no database and no copy of the sign-in code.
 *  - A ticket lives 60 seconds and works once, so a ticket seen in a log is useless.
 *
 * Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload, REALTIME_SECRET)).
 * Server-side only (Node crypto). Imported with a relative path by realtime/server.ts.
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const TICKET_TTL_SECONDS = 60;

export type TicketPayload = {
  v: 1;
  jti: string; // unique id: each ticket works once
  sub: string; // user id
  admin: boolean; // Admin sees / chats with everyone
  branches: string[]; // branches this person works in (who may see them online)
  exp: number; // unix seconds
};

export type Identity = Pick<TicketPayload, "sub" | "admin" | "branches">;

/** The shared secret must be long and random (32+ characters). */
export function validSecret(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.length >= 32;
}

function sign(data: string, secret: string) {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function createTicket(identity: Identity, secret: string, now = Date.now()): string {
  const payload: TicketPayload = {
    v: 1,
    jti: randomUUID(),
    sub: identity.sub,
    admin: identity.admin,
    branches: identity.branches,
    exp: Math.floor(now / 1000) + TICKET_TTL_SECONDS,
  };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${data}.${sign(data, secret)}`;
}

/** The payload if the ticket is genuine and not expired; otherwise null (never says why). */
export function verifyTicket(ticket: unknown, secret: string, now = Date.now()): TicketPayload | null {
  if (typeof ticket !== "string" || ticket.length > 4096) return null;
  const [data, signature, extra] = ticket.split(".");
  if (!data || !signature || extra !== undefined) return null;

  const expected = Buffer.from(sign(data, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as Partial<TicketPayload>;
    const valid =
      payload.v === 1 &&
      typeof payload.jti === "string" &&
      typeof payload.sub === "string" &&
      payload.sub.length > 0 &&
      typeof payload.admin === "boolean" &&
      Array.isArray(payload.branches) &&
      payload.branches.every((id) => typeof id === "string") &&
      typeof payload.exp === "number" &&
      payload.exp * 1000 > now;
    return valid ? (payload as TicketPayload) : null;
  } catch {
    return null;
  }
}
