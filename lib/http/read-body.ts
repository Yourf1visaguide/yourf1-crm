import { requireBrowserOrigin } from "./browser-origin";
import { ApiError } from "@/lib/api-error";

/** Bound the decoded byte stream even if the peer omits Content-Length. */
export async function readBytes(source: Request | Response, limit: number): Promise<Buffer> {
  const tooLarge = () => new ApiError("PAYLOAD_TOO_LARGE", "The data exceeds the allowed size.", 413);
  if (Number(source.headers.get("content-length")) > limit) {
    await source.body?.cancel();
    throw tooLarge();
  }
  if (!source.body) return Buffer.alloc(0);
  const reader = source.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function readJson(request: Request): Promise<unknown> {
  requireBrowserOrigin(request);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError("BAD_REQUEST", "Send a JSON request.", 415);
  }
  const bytes = await readBytes(request, 256 * 1024);
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new ApiError("INVALID_JSON", "Invalid JSON request body.", 400);
  }
}
