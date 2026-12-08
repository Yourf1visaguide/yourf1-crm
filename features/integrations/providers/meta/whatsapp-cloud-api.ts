import "server-only";

import { z } from "zod";

import { ProviderHttpError, providerFetchJson } from "../../core/http-client";
import { appSecretProof, graphVersion } from "./graph-client";
import { explainMetaError, type MetaErrorExplanation } from "./meta-error-explain";

/**
 * Low-level WhatsApp Cloud API calls. Use sendWhatsAppMessage() (features/messaging) instead of
 * calling this directly: it adds the 24-hour rule, idempotency, persistence and status tracking.
 * Token goes in the Authorization header (never the URL) + appsecret_proof.
 */

const phoneNumberIdSchema = z.string().regex(/^\d{5,30}$/, "Invalid Meta Phone Number ID.");

/** A failed Cloud API call, already explained in plain English. */
export class WhatsAppApiError extends Error {
  constructor(public readonly explanation: MetaErrorExplanation, public readonly definitelyRejected: boolean) {
    super(explanation.summary);
    this.name = "WhatsAppApiError";
  }
}

function endpointUrl(phoneNumberId: string, path: "messages" | "media", accessToken: string): URL {
  const id = phoneNumberIdSchema.parse(phoneNumberId);
  const url = new URL(`https://graph.facebook.com/${graphVersion()}/${id}/${path}`);
  url.searchParams.set("appsecret_proof", appSecretProof(accessToken));
  return url;
}

async function call<T>(url: URL, accessToken: string, body: string | FormData): Promise<T> {
  try {
    return await providerFetchJson<T>("graph", url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}),
      },
      body,
      timeoutMs: 20_000,
    });
  } catch (error) {
    if (error instanceof ProviderHttpError) throw new WhatsAppApiError(explainMetaError(error.body, error.status), error.status !== null && error.status >= 400 && error.status < 500 && error.status !== 408);
    throw error;
  }
}

const sendResponseSchema = z.object({ messages: z.array(z.object({ id: z.string().min(1).max(200) })).min(1) });

/** POST /{phone-number-id}/messages. Returns Meta's message id (wamid). */
export async function postWhatsAppMessage(phoneNumberId: string, accessToken: string, payload: Record<string, unknown>): Promise<string> {
  const body = JSON.stringify({ messaging_product: "whatsapp", ...payload });
  const response = sendResponseSchema.parse(await call(endpointUrl(phoneNumberId, "messages", accessToken), accessToken, body));
  return response.messages[0].id;
}

/** POST /{phone-number-id}/media (multipart). Returns a media id usable in a message. */
export async function uploadWhatsAppMedia(
  phoneNumberId: string,
  accessToken: string,
  file: { bytes: Uint8Array; mimeType: string; fileName: string },
): Promise<string> {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", file.mimeType);
  form.set("file", new Blob([new Uint8Array(file.bytes)], { type: file.mimeType }), file.fileName);

  const response = z.object({ id: z.string().min(1).max(200) }).parse(await call(endpointUrl(phoneNumberId, "media", accessToken), accessToken, form));
  return response.id;
}
