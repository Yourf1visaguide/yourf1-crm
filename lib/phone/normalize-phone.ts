import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

// Numbers typed without a country code are treated as Indian.
export const DEFAULT_PHONE_COUNTRY: CountryCode = "IN";

// E.164 allows at most 15 digits; anything far longer is junk, not a phone number.
const MAX_INPUT_LENGTH = 32;

/**
 * Canonical phone format used everywhere a phone identifies a person
 * (Client.normalizedPhone, Conversation.contactPhone): E.164, e.g. "+919876543210".
 *
 * Same person, same result: "9876543210", "09876543210", "+91 98765 43210" and
 * "919876543210" (WhatsApp sends this form) all become "+919876543210".
 * Foreign numbers must include their "+country code"; otherwise they are read as Indian.
 *
 * Returns null when the input is not a valid phone number.
 */
export function normalizePhone(
  raw: string | null | undefined,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): string | null {
  const value = raw?.trim();
  if (!value || value.length > MAX_INPUT_LENGTH) return null;

  // "00" is the international dialling prefix (0044... = +44...).
  const input = value.startsWith("00") ? `+${value.slice(2)}` : value;

  const parsed = parsePhoneNumberFromString(input, defaultCountry);
  return parsed?.isValid() ? parsed.number : null;
}

/** For logs: keep the country code and last 2 digits only ("+91******10"). */
export function maskPhone(e164: string | null | undefined): string {
  if (!e164) return "(none)";
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed) return "***";
  const national = parsed.nationalNumber;
  return `+${parsed.countryCallingCode}${"*".repeat(Math.max(national.length - 2, 0))}${national.slice(-2)}`;
}
