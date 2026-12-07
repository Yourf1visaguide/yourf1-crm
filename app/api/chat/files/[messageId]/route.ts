import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError } from "@/lib/api-response";
import { getStorage } from "@/lib/storage";
import { requireChatUser } from "@/features/chat/server/chat-access";
import { getChatFile } from "@/features/chat/server/chat-service";

type RouteContext = { params: Promise<{ messageId: string }> };

/**
 * GET /api/chat/files/:messageId[?download=1] — a chat photo/PDF, only for the two people in that
 * conversation (re-checked on every view; no public URL, no shared cache).
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const actor = await requireChatUser();
    const { messageId } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(messageId)) throw new ApiError("NOT_FOUND", "File not found.", 404);
    const file = await getChatFile(actor, messageId);

    const ascii = file.originalName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_").slice(0, 150) || "file";
    const download = request.nextUrl.searchParams.get("download") === "1";
    const etag = `"${file.sha256}"`;
    const headers = {
      "Content-Type": file.mimeType,
      "Cache-Control": "private, no-cache",
      ETag: etag,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.originalName.slice(0, 150))}`,
      "X-Content-Type-Options": "nosniff",
      // Chrome will not show a PDF under "sandbox"; PDFs are type-checked from their content at upload.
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
