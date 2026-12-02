/**
 * Turns a Meta (Graph / WhatsApp Cloud API) error into something staff can act on, and says
 * whether retrying later can help. Pure: no I/O, no secrets (safe to store and show).
 * Codes: https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes
 * (Approach informed by the MIT-licensed wacrm project, issue #505.)
 */

export type MetaErrorExplanation = {
  code: number | null;
  summary: string;
  // True when the same request may succeed later (rate limits, Meta outages, network).
  retryable: boolean;
  // Set when the integration itself needs fixing (token, permissions, number registration).
  integrationProblem: boolean;
  fbtraceId: string | null;
};

type MetaErrorBody = {
  error?: {
    code?: number;
    error_subcode?: number;
    message?: string;
    fbtrace_id?: string;
    error_data?: { details?: string };
  };
};

const TOKEN_HINT =
  "Create a permanent token (Meta Business Settings → System users) with whatsapp_business_messaging and whatsapp_business_management, then update it in Integrations.";

// Temporary on Meta's side or rate limits: retry later.
const RETRYABLE_CODES = new Set([1, 2, 4, 17, 32, 613, 80007, 130429, 131000, 131016, 131056, 131057, 133004]);

const KNOWN: Record<number, { summary: string; integrationProblem?: boolean }> = {
  190: { summary: `The WhatsApp access token is expired or revoked. ${TOKEN_HINT}`, integrationProblem: true },
  10: { summary: `The access token lacks a required permission. ${TOKEN_HINT}`, integrationProblem: true },
  200: { summary: `The access token lacks a required permission. ${TOKEN_HINT}`, integrationProblem: true },
  100: { summary: "Meta rejected a value in the request (check the template name, language or parameters)." },
  368: { summary: "The WhatsApp account is temporarily blocked for a policy violation. Check Meta Business Suite.", integrationProblem: true },
  131031: { summary: "The WhatsApp Business account is locked. Check Meta Business Suite.", integrationProblem: true },
  131042: { summary: "Meta billing problem: add or fix the payment method in Meta Business Suite.", integrationProblem: true },
  133010: { summary: "This WhatsApp number is not registered with the Cloud API.", integrationProblem: true },
  131026: { summary: "Message undeliverable: the number may not use WhatsApp, or the app is too old." },
  131030: { summary: "Test mode: this recipient is not in the allowed test numbers list." },
  131047: { summary: "More than 24 hours since the customer's last message. Send an approved template instead." },
  131049: { summary: "Meta did not deliver this marketing message (per-user marketing limit). Try later or use another channel." },
  131050: { summary: "The customer has stopped marketing messages from this business." },
  131051: { summary: "This message type is not supported." },
  131052: { summary: "Meta could not download the media file." },
  131053: { summary: "Meta could not process the uploaded media (type or size not allowed)." },
  131048: { summary: "Spam rate limit: too many messages were blocked or reported. Slow down sending." },
  131056: { summary: "Too many messages to this customer in a short time. It will be retried." },
  130429: { summary: "WhatsApp throughput limit reached. It will be retried." },
  80007: { summary: "WhatsApp Business account rate limit reached. It will be retried." },
  4: { summary: "Meta API rate limit reached. It will be retried." },
  131000: { summary: "Meta reported a temporary error. It will be retried." },
  131016: { summary: "WhatsApp is temporarily unavailable. It will be retried." },
  131057: { summary: "The WhatsApp account is in maintenance mode. It will be retried." },
  133004: { summary: "Meta server temporarily unavailable. It will be retried." },
  132000: { summary: "Template parameters do not match the approved template (wrong number of variables)." },
  132001: { summary: "Template not found in this language (check the name and language, and that it is approved)." },
  132005: { summary: "Template text is too long after filling in the variables." },
  132007: { summary: "Template content violates WhatsApp policy." },
  132012: { summary: "Template parameter format does not match the approved template." },
  132015: { summary: "Template is paused by Meta because of low quality." },
  132016: { summary: "Template is disabled by Meta." },
};

export function explainMetaError(body: unknown, httpStatus: number | null): MetaErrorExplanation {
  const error = (body as MetaErrorBody | null)?.error;
  const code = typeof error?.code === "number" ? error.code : null;
  const fbtraceId = error?.fbtrace_id ?? null;

  if (code === null) {
    // No Meta envelope: network failure, timeout or a 5xx.
    const serverSide = httpStatus === null || httpStatus >= 500;
    return {
      code: null,
      summary: serverSide ? "Could not reach WhatsApp (network or Meta outage). It will be retried." : `WhatsApp responded with HTTP ${httpStatus}.`,
      retryable: serverSide,
      integrationProblem: false,
      fbtraceId,
    };
  }

  const known = KNOWN[code];
  const details = error?.error_data?.details;
  return {
    code,
    summary: known?.summary ?? `WhatsApp error ${code}: ${details || error?.message || "unknown error"}`,
    retryable: RETRYABLE_CODES.has(code),
    integrationProblem: known?.integrationProblem ?? false,
    fbtraceId,
  };
}

export function isRetryableMetaCode(code: number | null): boolean {
  // No code = network/outage, which is worth retrying.
  return code === null || RETRYABLE_CODES.has(code);
}
