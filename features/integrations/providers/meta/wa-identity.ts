import { z } from "zod";

/**
 * WhatsApp identities (Meta Cloud API).
 *
 * Since WhatsApp usernames (2026), a customer may arrive WITHOUT a phone number: Meta then sends
 * only a business-scoped user id (BSUID), e.g. "IN.13491208655302741918" (or "IN.ENT.<digits>"
 * at portfolio level). A BSUID always has a 2-letter prefix and a dot, so it can never be
 * mistaken for a phone number.
 * Docs: https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids/
 * (Approach informed by the MIT-licensed wacrm project, issue #519.)
 */
export const BSUID_PATTERN = /^[A-Za-z]{2}\.(?:ENT\.)?[A-Za-z0-9]{4,64}$/;

export const bsuidSchema = z.string().trim().regex(BSUID_PATTERN);

// WhatsApp "wa_id": international number, digits only, no "+".
export const waIdSchema = z.string().regex(/^\d{6,15}$/);

export function isBsuid(value: string | null | undefined): boolean {
  return Boolean(value && BSUID_PATTERN.test(value.trim()));
}

/**
 * How Meta must be addressed when sending: a phone number goes in `to` (with
 * recipient_type "individual"); a BSUID goes in `recipient`. The two are mutually exclusive.
 */
export function recipientFields(target: { phone: string | null; waUserId: string | null }): Record<string, string> | null {
  // E.164 "+91..." -> digits only, as Meta expects.
  const digits = target.phone?.replace(/\D/g, "") ?? "";
  if (/^[1-9]\d{7,14}$/.test(digits)) return { recipient_type: "individual", to: digits };
  if (isBsuid(target.waUserId)) return { recipient: (target.waUserId as string).trim() };
  return null;
}
