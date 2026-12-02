import { sukamGuidSchema, sukamUidSchema } from "./sukam-client";

/**
 * Reads a Sukam event-hook body. The hook format differs between Sukam servers (form fields
 * "event=H&app=..&uniqueid=.." on the old docs; not documented for mycalls2), so this accepts
 * JSON or form data and the common field names. Pure (no I/O): unit-tested.
 *
 * Only the app id and call id are used. The hook is unauthenticated, so everything else is
 * ignored and the call is confirmed through Sukam's API before any lead is created.
 */

export type SukamHookResult =
  | { kind: "call"; app: string; uid: string }
  // In-progress event (call started, transfer...): acknowledged, nothing stored.
  | { kind: "ignore" }
  // Not a shape we know: only the field NAMES are reported (never values) so we can adapt.
  | { kind: "unknown"; fields: string[] };

// Old-docs codes: IN = incoming, TA/TC/TE = transfer attempt/connected/ended, H = hang-up.
const IN_PROGRESS_EVENTS = new Set(["in", "ta", "tc", "te", "incoming", "ringing", "answered", "transfer"]);

const APP_FIELDS = ["app", "guid", "aguid", "appId", "app_id", "appGuid"];
const UID_FIELDS = ["uniqueid", "uid", "uniqueId", "callId", "call_id"];
const EVENT_FIELDS = ["event", "type", "eventType", "event_type"];

export function parseSukamHookBody(contentType: string | null, rawBody: string): SukamHookResult {
  const fields = readFields(contentType, rawBody);
  if (!fields) return { kind: "unknown", fields: [] };

  const event = pick(fields, EVENT_FIELDS)?.toLowerCase() ?? null;
  if (event && IN_PROGRESS_EVENTS.has(event)) return { kind: "ignore" };

  const app = sukamGuidSchema.safeParse(pick(fields, APP_FIELDS));
  const uid = sukamUidSchema.safeParse(pick(fields, UID_FIELDS));

  // "H" / "hangup" / any other event that names a call: a trigger to check that call.
  if (app.success && uid.success) return { kind: "call", app: app.data, uid: uid.data };

  return { kind: "unknown", fields: Object.keys(fields).slice(0, 30) };
}

function readFields(contentType: string | null, rawBody: string): Record<string, string> | null {
  const type = contentType?.split(";")[0]?.trim().toLowerCase();

  if (type === "application/json") {
    try {
      const parsed: unknown = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      // Some senders wrap the event in { data: {...} }.
      const object = (parsed as Record<string, unknown>).data && typeof (parsed as Record<string, unknown>).data === "object"
        ? ((parsed as Record<string, unknown>).data as Record<string, unknown>)
        : (parsed as Record<string, unknown>);
      return Object.fromEntries(
        Object.entries(object)
          .filter(([, value]) => typeof value === "string" || typeof value === "number")
          .map(([key, value]) => [key, String(value)]),
      );
    } catch {
      return null;
    }
  }

  if (type === "application/x-www-form-urlencoded" || !type) {
    return Object.fromEntries(new URLSearchParams(rawBody));
  }

  return null;
}

function pick(fields: Record<string, string>, names: string[]): string | undefined {
  for (const name of names) {
    const value = fields[name]?.trim();
    if (value) return value;
  }
  return undefined;
}
