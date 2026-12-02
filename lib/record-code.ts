import "server-only";
import crypto from "node:crypto";

/**
 * Human-readable record code, e.g. "LEAD-20261124-9F3A1C2B" (date in India time).
 * Same format as the manual lead form, so codes look alike whatever created the record.
 */
export function generateRecordCode(prefix: string): string {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date())
    .replaceAll("-", "");

  return `${prefix}-${date}-${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
}
