import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError } from "@/lib/api-response";
import { getStorage } from "@/lib/storage";
import { routeId } from "@/features/client-profile/server/route-helpers";
import { getDocumentFile } from "@/features/documents/server/application-documents";

type RouteContext = { params: Promise<{ id: string; versionId: string }> };

/** "passport (1).pdf" -> safe for a header; non-ASCII goes in filename*. */
function disposition(name: string, download: boolean) {
  const ascii = name.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_").slice(0, 150) || "document";
  return `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name.slice(0, 150))}`;
}

/**
 * GET /api/clients/:id/documents/files/:versionId[?download=1] — one uploaded document file.
 * Same access as the Documents tab (re-checked on every view; no public URL, no shared cache).
 * Not allowed looks like "not found".
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { id, versionId } = await params;
    const file = await getDocumentFile(routeId(id), routeId(versionId, "File"));
    const etag = `"${file.sha256}"`;
    const headers = {
      "Content-Type": file.mimeType,
      "Cache-Control": "private, no-cache",
      ETag: etag,
      "Content-Disposition": disposition(file.originalName, request.nextUrl.searchParams.get("download") === "1"),
      "X-Content-Type-Options": "nosniff",
      // Nothing in the file can run scripts against the CRM. Chrome refuses to show a PDF under
      // "sandbox", so PDFs (type checked from the content at upload) get the rest of the policy.
      "Content-Security-Policy": `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'${file.mimeType === "application/pdf" ? "" : "; sandbox"}`,
      "Cross-Origin-Resource-Policy": "same-origin",
    };
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });

    const stream = await getStorage(file.driver).get(file.storageKey);
    if (!stream) throw new ApiError("NOT_FOUND", "File not found.", 404);
    return new Response(stream, { headers: { ...headers, "Content-Length": String(file.sizeBytes) } });
  } catch (error) {
    return handleApiError(error);
  }
}
