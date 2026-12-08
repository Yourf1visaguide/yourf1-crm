import "server-only";

import { z } from "zod";

import { providerFetchJson } from "../../core/http-client";
import { PermanentIntegrationError } from "../../core/types";

// Docs: https://mycalls2.sukamapps.com/api-docs  (API key header: X-APIKey)
// Sukam runs more than one server; accounts live on one of them. Only these hosts are allowed
// (also listed in core/http-client.ts). Choose with SUKAM_API_HOST; default mycalls2.
const SUKAM_HOSTS = ["mycalls2.sukamapps.com", "mycalls.sukamapps.com"] as const;

function apiBase(): string {
  const configured = process.env.SUKAM_API_HOST?.trim().toLowerCase();
  const host = SUKAM_HOSTS.find((item) => item === configured) ?? SUKAM_HOSTS[0];
  return `https://${host}/api/v1`;
}

// App GUID: short numeric ("165") or UUID ("11f1212c-2048-c028-abc7-36bee795a727").
// Call uid: UUID (new API) or "1498110438.13" (old API).
export const sukamGuidSchema = z.string().trim().regex(/^[A-Za-z0-9-]{1,64}$/);
export const sukamUidSchema = z.string().trim().regex(/^[A-Za-z0-9._-]{1,64}$/);

// Numbers come back as numbers or strings depending on the endpoint; accept both.
const numberish = z.union([z.number(), z.string().max(20)]).nullish();

const transferSchema = z.object({
  attemptId: z.string().max(100).nullish(),
  // answered | noanswer | busy | congestion | CANCEL ... (case varies)
  disposition: z.string().max(40).nullish(),
  du: numberish,
  time: z.string().max(40).nullish(),
});

export const sukamCallSchema = z.object({
  uid: sukamUidSchema,
  cli: z.string().max(40).nullish(), // caller number "as it was received"
  time: z.string().max(40).nullish(), // ISO 8601 with +05:30
  active: z.boolean().nullish(),
  duration: numberish,
  transfer: z.array(transferSchema).max(50).nullish(),
});

export type SukamCall = z.infer<typeof sukamCallSchema>;

const callListSchema = z.object({
  page: z.object({ totalPages: z.number().int().optional(), pageNumber: z.number().int().optional() }).optional(),
  data: z.array(z.unknown()).max(500).default([]),
});

function appUrl(guid: string, path: string): URL {
  // Validated before building the URL, so nothing from a payload can change the host or path.
  const safeGuid = sukamGuidSchema.parse(guid);
  return new URL(`${apiBase()}/app/${safeGuid}/${path}`);
}

/**
 * Verify-by-fetch: the webhook is unauthenticated, so the call is confirmed through Sukam's API
 * (with our API key). Returns null when Sukam does not know the call.
 */
export async function fetchSukamCall(guid: string, uid: string, apiKey: string): Promise<SukamCall | null> {
  const url = appUrl(guid, "call");
  url.searchParams.set("uid", sukamUidSchema.parse(uid));

  const body = await providerFetchJson("sukam", url, { headers: { "X-APIKey": apiKey } });

  // New API: { page, data: [call] }. Older servers may return the call or { data: call }.
  const candidate = unwrapCall(body);
  const parsed = sukamCallSchema.safeParse(candidate);
  if (!parsed.success) return null;
  if (parsed.data.uid !== uid) throw new PermanentIntegrationError("Sukam returned a different call than requested.");
  return parsed.data;
}

/**
 * Calls since a DATE (one page). Used by the poller to catch missed webhooks.
 * `since` is day-level ("YYYY-MM-DD") per the docs: the caller filters by exact time.
 */
export async function listSukamCalls(
  guid: string,
  apiKey: string,
  sinceDate: string,
  page: number,
): Promise<{ calls: SukamCall[]; totalPages: number }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sinceDate)) throw new PermanentIntegrationError("Invalid Sukam since date.");

  const url = appUrl(guid, "calls");
  url.searchParams.set("since", sinceDate);
  url.searchParams.set("items", "500");
  // New API pages with "pageNo"; older servers used "pg". Unknown parameters are ignored.
  url.searchParams.set("pageNo", String(page));
  url.searchParams.set("pg", String(page));

  const body = callListSchema.parse(await providerFetchJson("sukam", url, { headers: { "X-APIKey": apiKey } }));
  const calls = body.data.flatMap((item) => {
    const call = sukamCallSchema.safeParse(item);
    return call.success ? [call.data] : [];
  });

  return { calls, totalPages: body.page?.totalPages ?? 1 };
}

function unwrapCall(body: unknown): unknown {
  if (body && typeof body === "object" && "data" in body) {
    const data = (body as { data: unknown }).data;
    return Array.isArray(data) ? data[0] : data;
  }
  return body;
}

/**
 * "answered" when any transfer attempt was answered, otherwise "missed".
 * Sukam writes it as "answered" (old API) or "ANSWER" (mycalls2, seen on real calls).
 */
export function callOutcome(call: Pick<SukamCall, "transfer">): "answered" | "missed" {
  return call.transfer?.some((attempt) => attempt.disposition?.toLowerCase().startsWith("answer")) ? "answered" : "missed";
}

/** Calendar date in India time ("YYYY-MM-DD"), the format the calls API expects for `since`. */
export function toIstDate(date: Date): string {
  return new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Call start time as a Date, or null when missing/invalid. */
export function callTime(call: Pick<SukamCall, "time">): Date | null {
  const date = call.time ? new Date(call.time) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}
