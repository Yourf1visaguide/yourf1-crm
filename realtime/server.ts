/**
 * YourF1 real-time server (Socket.IO). Runs as its own process next to Next.js:
 *   dev:  npm run dev        (starts both)
 *   prod: npm run realtime   (behind nginx: /socket.io/ → 127.0.0.1:3001)
 *
 * What it does — and deliberately does NOT do:
 *  - Holds one WebSocket per open browser tab and rings the "doorbell" ("new message 123").
 *  - Tracks who is online (in memory; never saved).
 *  - It never sees message text, never reads the database, never accepts chat messages.
 *    Sending, editing and reading messages all go through the Next.js API (permission checks,
 *    audit, database first). If this server is down, chat still works (it just refreshes slower).
 *
 * Two listeners:
 *  1. PUBLIC  127.0.0.1:3001  browsers (through nginx). Ticket + origin checked before connecting.
 *  2. PRIVATE 127.0.0.1:3002  Next.js only ("send this event to these users", "kick this user").
 *     Never put this one behind nginx. Protected by REALTIME_SECRET as well.
 *
 * Security checklist (see OWASP WebSocket cheat sheet):
 *  - Origin allowlist on every connection (stops other websites using a signed-in browser).
 *  - Auth BEFORE the connection exists (Engine.IO allowRequest), with a 60 s single-use ticket.
 *  - The server picks the rooms; browsers cannot join anything.
 *  - Browsers may send exactly one event (a fresh ticket); anything else / flooding → disconnect.
 *  - Tiny payload limit, per-IP connection-attempt limit, per-person tab limit.
 *  - Re-checked every 10 minutes: a deactivated or signed-out person cannot renew, so is dropped.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { Server, type Socket } from "socket.io";

import { CLIENT_EVENTS, REALTIME_EVENTS, isPublishableEvent, type PresenceEvent } from "../lib/realtime/events";
import { canSeePresence, presenceRooms } from "../lib/realtime/presence";
import { TICKET_TTL_SECONDS, validSecret, verifyTicket, type Identity } from "../lib/realtime/ticket";

// ----------------------------------------------------------------------------- configuration

const SECRET = process.env.REALTIME_SECRET;
if (!validSecret(SECRET)) {
  console.error("[realtime] REALTIME_SECRET is missing or shorter than 32 characters. Not starting.");
  process.exit(1);
}

const PUBLIC_PORT = Number(process.env.REALTIME_PORT ?? 3001);
// 127.0.0.1 = only nginx on this machine can reach it. ("0.0.0.0" only to test from a phone on the LAN.)
const PUBLIC_HOST = process.env.REALTIME_HOST || "127.0.0.1";
const PRIVATE_PORT = Number(process.env.REALTIME_INTERNAL_PORT ?? 3002);
// Behind nginx the real client address is in X-Real-IP; only trust it when nginx is really there.
const TRUST_PROXY = process.env.REALTIME_TRUST_PROXY === "1";

// Websites allowed to connect: REALTIME_ALLOWED_ORIGINS (comma separated), else the app's own URL.
const ALLOWED_ORIGINS = new Set(
  (process.env.REALTIME_ALLOWED_ORIGINS || process.env.BETTER_AUTH_URL || "http://localhost:3000")
    .split(",")
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean),
);

const SESSION_RECHECK_MS = 10 * 60_000; // a ticket keeps a connection alive this long
const MAX_TABS_PER_PERSON = 10;
const MAX_ATTEMPTS_PER_IP_PER_MINUTE = 60;
const MAX_CLIENT_EVENTS_PER_MINUTE = 10; // the browser only renews its ticket (~every 8 min)
const OFFLINE_GRACE_MS = 8_000; // a page reload should not show "offline" to colleagues

// ------------------------------------------------------------------------------ small helpers

function log(message: string) {
  console.log(`[realtime] ${new Date().toISOString()} ${message}`);
}

function clientIp(req: IncomingMessage) {
  const forwarded = TRUST_PROXY ? req.headers["x-real-ip"] : undefined;
  return (typeof forwarded === "string" && forwarded) || req.socket.remoteAddress || "unknown";
}

/** Counts per key in a sliding minute (connection attempts per IP, events per socket). */
function createLimiter(limit: number, windowMs = 60_000) {
  const hits = new Map<string, number[]>();
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, times] of hits) {
      const recent = times.filter((time) => time > cutoff);
      if (recent.length) hits.set(key, recent);
      else hits.delete(key);
    }
  }, windowMs).unref();
  return (key: string) => {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((time) => time > now - windowMs);
    recent.push(now);
    hits.set(key, recent);
    return recent.length <= limit;
  };
}

const attemptAllowed = createLimiter(MAX_ATTEMPTS_PER_IP_PER_MINUTE);
const eventAllowed = createLimiter(MAX_CLIENT_EVENTS_PER_MINUTE);

// Tickets already used (single use). Kept until they would have expired anyway.
const revokedAt = new Map<string, number>();
const usedTickets = new Map<string, number>();
setInterval(() => {
  const now = Date.now();
  for (const [id, at] of revokedAt) if (at + TICKET_TTL_SECONDS * 1000 < now) revokedAt.delete(id);
  for (const [jti, expiresAt] of usedTickets) if (expiresAt <= now) usedTickets.delete(jti);
}, 60_000).unref();

/** Verifies a ticket and burns it. */
type ConnectionIdentity = Identity & { issuedAt: number; expiresAt: number };

function redeemTicket(ticket: unknown): ConnectionIdentity | null {
  const payload = verifyTicket(ticket, SECRET as string);
  if (!payload || usedTickets.has(payload.jti)) return null;
  const issuedAt = (payload.exp - TICKET_TTL_SECONDS) * 1000;
  if (issuedAt <= (revokedAt.get(payload.sub) ?? 0)) return null;
  usedTickets.set(payload.jti, payload.exp * 1000);
  return { sub: payload.sub, admin: payload.admin, branches: payload.branches, issuedAt, expiresAt: payload.exp * 1000 };
}

// ------------------------------------------------------------------------------ presence

type Online = { identity: Identity; sockets: Set<string>; offlineTimer: NodeJS.Timeout | null };
const online = new Map<string, Online>();

function announce(identity: Identity, isOnline: boolean) {
  const event: PresenceEvent = { userId: identity.sub, online: isOnline };
  io.to(presenceRooms(identity).announceTo).emit(REALTIME_EVENTS.presence, event);
}

function cameOnline(socket: Socket, identity: Identity) {
  const entry = online.get(identity.sub);
  if (entry) {
    entry.sockets.add(socket.id);
    entry.identity = identity; // branches may have changed since the first tab
    if (entry.offlineTimer) {
      clearTimeout(entry.offlineTimer); // reloaded the page in time: nobody saw "offline"
      entry.offlineTimer = null;
    }
  } else {
    online.set(identity.sub, { identity, sockets: new Set([socket.id]), offlineTimer: null });
    announce(identity, true);
  }

  // Who is online now, filtered to the people this person may see.
  const visible = [...online.values()].filter((other) => other.identity.sub !== identity.sub && canSeePresence(identity, other.identity));
  socket.emit(REALTIME_EVENTS.presenceSnapshot, { userIds: visible.map((other) => other.identity.sub) });
}

function wentOffline(socket: Socket, userId: string) {
  const entry = online.get(userId);
  if (!entry) return;
  entry.sockets.delete(socket.id);
  if (entry.sockets.size > 0 || entry.offlineTimer) return;
  entry.offlineTimer = setTimeout(() => {
    online.delete(userId);
    announce(entry.identity, false);
  }, OFFLINE_GRACE_MS);
}

// ------------------------------------------------------------------------- public listener

const publicServer = createServer((_req, res) => {
  // Plain HTTP requests are not served here (only WebSocket upgrades via Socket.IO).
  res.writeHead(404).end();
});

type AuthedRequest = IncomingMessage & { identity?: ConnectionIdentity };

const io = new Server(publicServer, {
  path: "/socket.io/",
  // WebSocket only: no HTTP long-polling, so no cookies/CORS surface. If WebSockets are blocked,
  // the browser falls back to the API refresh (every 3 minutes + on focus).
  transports: ["websocket"],
  serveClient: false,
  maxHttpBufferSize: 4 * 1024,
  pingInterval: 25_000,
  pingTimeout: 20_000,
  connectTimeout: 10_000,

  // Runs before the connection exists (Engine.IO level), so a refused browser gets nothing.
  allowRequest: (req, callback) => {
    const origin = (req.headers.origin ?? "").replace(/\/+$/, "");
    if (!ALLOWED_ORIGINS.has(origin)) return callback("origin not allowed", false);
    if (!attemptAllowed(clientIp(req))) return callback("too many attempts", false);

    const url = new URL(req.url ?? "/", "http://localhost");
    const identity = redeemTicket(url.searchParams.get("ticket"));
    if (!identity) return callback("invalid ticket", false);
    if ((online.get(identity.sub)?.sockets.size ?? 0) >= MAX_TABS_PER_PERSON) return callback("too many tabs", false);

    (req as AuthedRequest).identity = identity;
    callback(null, true);
  },
});

io.on("connection", (socket) => {
  const identity = (socket.request as AuthedRequest).identity;
  if (!identity || identity.expiresAt <= Date.now() || identity.issuedAt <= (revokedAt.get(identity.sub) ?? 0)) {
    socket.disconnect(true);
    return;
  }
  socket.data.userId = identity.sub;
  socket.data.validUntil = Date.now() + SESSION_RECHECK_MS;

  // The server decides the rooms. A personal room for doorbells + presence rooms.
  void socket.join([`user:${identity.sub}`, ...presenceRooms(identity).listen]);
  cameOnline(socket, identity);

  // Anything a browser sends counts towards its limit; flooding = disconnect.
  socket.onAny(() => {
    if (!eventAllowed(socket.id)) socket.disconnect(true);
  });

  // The one allowed event: a fresh ticket (same person) keeps the connection alive.
  socket.on(CLIENT_EVENTS.authRefresh, (ticket: unknown, ack?: unknown) => {
    const renewed = redeemTicket(ticket);
    const ok = renewed !== null && renewed.sub === identity.sub && renewed.admin === identity.admin
      && renewed.branches.length === identity.branches.length && renewed.branches.every((id) => identity.branches.includes(id));
    if (ok) socket.data.validUntil = Date.now() + SESSION_RECHECK_MS;
    if (typeof ack === "function") ack({ ok });
    if (!ok) socket.disconnect(true);
  });

  socket.on("disconnect", () => wentOffline(socket, identity.sub));
});

// Drop connections whose ticket was not renewed (signed out / deactivated / tab asleep).
setInterval(() => {
  const now = Date.now();
  for (const socket of io.sockets.sockets.values()) {
    if (typeof socket.data.validUntil !== "number" || socket.data.validUntil < now) socket.disconnect(true);
  }
}, 30_000).unref();

// ------------------------------------------------------------------------ private listener

function authorized(req: IncomingMessage) {
  const given = Buffer.from(req.headers.authorization ?? "");
  const expected = Buffer.from(`Bearer ${SECRET}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function readBody(req: IncomingMessage, limit = 16 * 1024): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new Error("too large");
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function reply(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

const isId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);

const privateServer = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/health") {
      return reply(res, 200, { ok: true, connections: io.sockets.sockets.size, people: online.size });
    }
    if (req.method !== "POST" || !authorized(req)) return reply(res, 404, { ok: false });

    const body = (await readBody(req)) as Record<string, unknown>;

    // "Ring the doorbell for these people."
    if (req.url === "/emit") {
      const userIds = Array.isArray(body.userIds) ? body.userIds.filter(isId).slice(0, 200) : [];
      if (!isPublishableEvent(body.event) || userIds.length === 0 || typeof body.data !== "object" || body.data === null) {
        return reply(res, 400, { ok: false });
      }
      io.to(userIds.map((id) => `user:${id}`)).emit(body.event, body.data);
      return reply(res, 200, { ok: true });
    }

    // "Disconnect this person now" (signed out, deactivated).
    if (req.url === "/kick") {
      if (!isId(body.userId)) return reply(res, 400, { ok: false });
      revokedAt.set(body.userId, Date.now());
      const entry = online.get(body.userId);
      if (entry) {
        if (entry.offlineTimer) clearTimeout(entry.offlineTimer);
        online.delete(body.userId);
        announce(entry.identity, false);
      }
      io.in(`user:${body.userId}`).disconnectSockets(true);
      return reply(res, 200, { ok: true });
    }

    return reply(res, 404, { ok: false });
  } catch {
    return reply(res, 400, { ok: false });
  }
});

// ---------------------------------------------------------------------------------- start

// Bound to 127.0.0.1: reachable only from this machine (nginx forwards the public one).
// The private listener is ALWAYS 127.0.0.1.
publicServer.listen(PUBLIC_PORT, PUBLIC_HOST, () => log(`public listener on ${PUBLIC_HOST}:${PUBLIC_PORT}, origins: ${[...ALLOWED_ORIGINS].join(", ")}`));
privateServer.listen(PRIVATE_PORT, "127.0.0.1", () => log(`private listener on 127.0.0.1:${PRIVATE_PORT}`));

function shutdown() {
  log("shutting down");
  void io.close();
  privateServer.close();
  setTimeout(() => process.exit(0), 2_000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
