import "server-only";

/**
 * App-level integration secrets (per-branch tokens live encrypted in the database).
 * Read on the server only; never NEXT_PUBLIC_, never logged, never returned.
 * A missing or weak secret disables that webhook (fail closed) instead of accepting unverified data.
 */

type SecretName =
  | "META_APP_SECRET" // verifies Meta webhook signatures (X-Hub-Signature-256)
  | "META_VERIFY_TOKEN" // Meta webhook subscription handshake
  | "SUKAM_WEBHOOK_TOKEN_HASH" // SHA-256 (hex) of the secret token in the Sukam webhook URL
  | "CRON_SECRET" // protects the job tick endpoint
  | "DEV_WEBHOOK_SECRET"; // dev-only test webhook; ignored in production

// Minimum length so a short, guessable value is rejected.
const MIN_LENGTH: Record<SecretName, number> = {
  META_APP_SECRET: 16,
  META_VERIFY_TOKEN: 16,
  SUKAM_WEBHOOK_TOKEN_HASH: 64,
  CRON_SECRET: 32,
  DEV_WEBHOOK_SECRET: 32,
};

// Exact format where one is known, so a typo (e.g. a stray quote) is reported, not silently wrong.
const FORMAT: Partial<Record<SecretName, { pattern: RegExp; description: string }>> = {
  SUKAM_WEBHOOK_TOKEN_HASH: { pattern: /^[0-9a-fA-F]{64}$/, description: "exactly 64 hex characters (the SHA-256 of the URL token)" },
};

const warned = new Set<SecretName>();

function warnOnce(name: SecretName, message: string) {
  if (warned.has(name)) return;
  warned.add(name);
  console.warn(`[integrations] ${name} ${message}; this endpoint is disabled.`);
}

/** Returns the secret, or null (with one server-log warning) when missing, too short or malformed. */
export function getIntegrationSecret(name: SecretName): string | null {
  const value = process.env[name]?.trim();

  if (!value || value.length < MIN_LENGTH[name]) {
    warnOnce(name, `is missing or shorter than ${MIN_LENGTH[name]} characters`);
    return null;
  }

  const format = FORMAT[name];
  if (format && !format.pattern.test(value)) {
    warnOnce(name, `must be ${format.description} (check for quotes or spaces in .env)`);
    return null;
  }

  return value;
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}
