import "server-only";

import type { RealtimeEvent } from "./events";

/**
 * Next.js → real-time server (private listener, same machine). Best effort by design:
 * the change is already saved in the database, so if the real-time server is down we only log it
 * and the browsers pick the change up on their next refresh. A chat send NEVER fails because of this.
 *
 * Call AFTER the database transaction has committed (otherwise a browser could be told about a
 * message that then rolls back).
 */

const INTERNAL_URL = (process.env.REALTIME_INTERNAL_URL || "http://127.0.0.1:3002").replace(/\/+$/, "");
const TIMEOUT_MS = 1500;

async function post(path: string, body: unknown) {
  const secret = process.env.REALTIME_SECRET;
  if (!secret || secret.length < 32) return false; // real-time not set up: polling only
  try {
    const response = await fetch(`${INTERNAL_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    return response.ok;
  } catch (error) {
    console.warn(`[realtime] ${path} failed:`, error instanceof Error ? error.message : error);
    return false;
  }
}

/** Ring the doorbell for these people (ids only in `data`, never message text). */
export function publishToUsers(userIds: string[], event: RealtimeEvent, data: Record<string, string>) {
  const unique = [...new Set(userIds)].filter(Boolean);
  if (unique.length === 0) return Promise.resolve(false);
  return post("/emit", { userIds: unique, event, data });
}

/** Close every open connection of this person now (signed out, deactivated). */
export function kickUser(userId: string) {
  return post("/kick", { userId });
}
