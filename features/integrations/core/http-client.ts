import "server-only";

/**
 * Outbound calls to providers (Meta Graph API, Sukam API). SSRF-safe by construction:
 * HTTPS only, fixed host allow-list, no redirects, timeout and response size cap.
 * URLs are always built from our own constants, never taken from webhook payloads.
 */

// lookaside.fbsbx.com: where Meta serves WhatsApp media downloads (URL comes from the Graph API).
// mycalls / mycalls2: Sukam API servers (accounts live on one of them).
const ALLOWED_HOSTS = new Set(["graph.facebook.com", "lookaside.fbsbx.com", "mycalls.sukamapps.com", "mycalls2.sukamapps.com"]);

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export class ProviderHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    // Parsed error body (e.g. Meta's { error: { code: 190 } }); never contains our secrets.
    public readonly body: unknown = null,
  ) {
    super(message);
    this.name = "ProviderHttpError";
  }
}

type ProviderRequest = {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  // JSON string, or FormData for file uploads (fetch sets the multipart boundary itself).
  body?: string | FormData;
  timeoutMs?: number;
};

function assertAllowed(url: URL) {
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname) || url.username || url.password) {
    throw new ProviderHttpError(`Blocked outbound request to ${url.hostname}`, null);
  }
}

/** Binary download (WhatsApp media) with the same SSRF rules and a size cap. */
export async function providerFetchBytes(url: URL, request: { headers?: Record<string, string>; maxBytes: number; timeoutMs?: number }): Promise<{ bytes: Uint8Array; contentType: string | null }> {
  assertAllowed(url);

  let response: Response;
  try {
    response = await fetch(url, {
      headers: request.headers,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(request.timeoutMs ?? 30_000),
    });
  } catch (error) {
    throw new ProviderHttpError(`Download from ${url.hostname} failed: ${(error as Error).name}`, null);
  }

  if (!response.ok) throw new ProviderHttpError(`${url.hostname} responded ${response.status}`, response.status);

  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > request.maxBytes) throw new ProviderHttpError("File too large", response.status);

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > request.maxBytes) throw new ProviderHttpError("File too large", response.status);
  return { bytes, contentType: response.headers.get("content-type") };
}

export async function providerFetchJson<T = unknown>(url: URL, request: ProviderRequest = {}): Promise<T> {
  assertAllowed(url);

  let response: Response;
  try {
    response = await fetch(url, {
      method: request.method ?? "GET",
      headers: { Accept: "application/json", ...request.headers },
      body: request.body,
      redirect: "manual", // a redirect could point anywhere; treat it as an error
      cache: "no-store",
      signal: AbortSignal.timeout(request.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (error) {
    // Network error / timeout: temporary, the caller retries later.
    throw new ProviderHttpError(`Request to ${url.hostname} failed: ${(error as Error).name}`, null);
  }

  if (response.status >= 300 && response.status < 400) {
    throw new ProviderHttpError(`Unexpected redirect from ${url.hostname}`, response.status);
  }

  const text = await readLimitedText(response);
  const body = parseJson(text);

  if (!response.ok) {
    throw new ProviderHttpError(`${url.hostname} responded ${response.status}`, response.status, body);
  }

  return body as T;
}

async function readLimitedText(response: Response): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > MAX_RESPONSE_BYTES) throw new ProviderHttpError("Provider response too large", response.status);

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > MAX_RESPONSE_BYTES) throw new ProviderHttpError("Provider response too large", response.status);
  return buffer.toString("utf8");
}

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
