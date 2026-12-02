/**
 * IP address and browser of the request that caused an audit row (shown as "IP / Source" on the
 * Activity page). Pure helper: also used by lib/audit/auth-audit.ts, which cannot import server-only.
 * Behind a proxy/host, x-forwarded-for is set by the platform; the first entry is the visitor.
 */
export type AuditRequestInfo = { ip?: string; userAgent?: string };

export function requestInfoFromHeaders(headers: Headers | null | undefined): AuditRequestInfo {
  if (!headers) return {};
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = (forwarded || headers.get("x-real-ip") || "").slice(0, 64);
  const userAgent = headers.get("user-agent")?.slice(0, 200) ?? "";
  return { ...(ip ? { ip } : {}), ...(userAgent ? { userAgent } : {}) };
}
