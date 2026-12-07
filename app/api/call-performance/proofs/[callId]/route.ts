import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError } from "@/lib/api-response";
import { getStorage } from "@/lib/storage";
import { prisma } from "@/lib/prisma";
import { requirePerformanceViewer } from "@/features/call-performance/server/performance-access";

type RouteContext = { params: Promise<{ callId: string }> };

/**
 * GET /api/call-performance/proofs/:callId — the screenshot attached to a call. Only the person
 * who made the call, or Admin. Every "not allowed" looks like "not found"; access is re-checked on
 * every view (no public URL, no shared cache).
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { actor, seesAll } = await requirePerformanceViewer();
    const { callId } = await params;
    const notFound = new ApiError("NOT_FOUND", "Screenshot not found.", 404);
    if (!callId || callId.length > 64) throw notFound;

    const call = await prisma.leadCallAttempt.findUnique({
      where: { id: callId },
      select: { attemptedById: true, proofFile: { select: { driver: true, storageKey: true, mimeType: true, sizeBytes: true, sha256: true } } },
    });
    if (!call?.proofFile || (!seesAll && call.attemptedById !== actor.id)) throw notFound;

    const file = call.proofFile;
    const etag = `"${file.sha256}"`;
    const headers = {
      "Content-Type": file.mimeType,
      "Cache-Control": "private, no-cache",
      ETag: etag,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    };
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });

    const stream = await getStorage(file.driver).get(file.storageKey);
    if (!stream) throw notFound;
    return new Response(stream, { headers: { ...headers, "Content-Length": String(file.sizeBytes) } });
  } catch (error) {
    return handleApiError(error);
  }
}
