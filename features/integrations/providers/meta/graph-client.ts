import "server-only";

import { createHmac } from "node:crypto";

import { z } from "zod";

import { ProviderHttpError, providerFetchJson } from "../../core/http-client";
import { getIntegrationSecret } from "../../core/integration-env";
import { PermanentIntegrationError } from "../../core/types";

// Graph API version (each is supported ~2 years). Override with META_GRAPH_API_VERSION, e.g. "v24.0".
export function graphVersion(): string {
  const value = process.env.META_GRAPH_API_VERSION?.trim();
  return value && /^v\d{1,3}\.\d{1,2}$/.test(value) ? value : "v23.0";
}

/**
 * appsecret_proof = HMAC-SHA256(app secret, access token). Meta recommends it (and the app
 * can enforce it): a leaked token alone is then useless without our app secret.
 */
export function appSecretProof(accessToken: string): string {
  const appSecret = getIntegrationSecret("META_APP_SECRET");
  if (!appSecret) throw new PermanentIntegrationError("META_APP_SECRET is not configured.");
  return createHmac("sha256", appSecret).update(accessToken).digest("hex");
}

const leadSchema = z.object({
  id: z.string().max(50),
  created_time: z.string().max(40).optional(),
  form_id: z.string().max(50).optional(),
  ad_id: z.string().max(50).optional(),
  campaign_id: z.string().max(50).optional(),
  platform: z.string().max(20).optional(), // "fb" | "ig"
  is_organic: z.boolean().optional(),
  field_data: z
    .array(z.object({ name: z.string().max(200), values: z.array(z.string().max(2000)).max(50) }))
    .max(100)
    .default([]),
});

export type MetaLead = z.infer<typeof leadSchema>;

/**
 * Fetches one Lead Ads submission (the webhook only carries ids, not answers).
 * The token goes in the Authorization header, never in the URL, so it cannot leak into logs.
 */
export async function fetchMetaLead(leadgenId: string, accessToken: string): Promise<MetaLead> {
  if (!/^\d{1,30}$/.test(leadgenId)) throw new PermanentIntegrationError("Invalid leadgen id.");

  const url = new URL(`https://graph.facebook.com/${graphVersion()}/${leadgenId}`);
  url.searchParams.set("fields", "created_time,field_data,form_id,ad_id,campaign_id,platform,is_organic");
  url.searchParams.set("appsecret_proof", appSecretProof(accessToken));

  try {
    const body = await providerFetchJson("graph", url, { headers: { Authorization: `Bearer ${accessToken}` } });
    return leadSchema.parse(body);
  } catch (error) {
    throw describeGraphError(error);
  }
}

/** Turns Graph errors into clear messages for the admin page (never includes the token). */
function describeGraphError(error: unknown): unknown {
  if (!(error instanceof ProviderHttpError)) return error;

  const code = (error.body as { error?: { code?: number } } | null)?.error?.code;
  if (code === 190) {
    return new ProviderHttpError("Meta rejected the Page access token (expired or revoked). Update it in Integrations.", error.status, error.body);
  }
  if (code === 10 || code === 200) {
    return new ProviderHttpError("Meta denied access to this lead (missing leads_retrieval permission or Page role).", error.status, error.body);
  }
  return error;
}
