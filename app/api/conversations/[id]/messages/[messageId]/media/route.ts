import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { getStorage } from "@/lib/storage";
import { requireConversationAccess } from "@/features/conversations/server/conversation-access";
import { ensureMessageMedia } from "@/features/messaging/inbound-media";

type RouteContext = { params: Promise<{ id: string; messageId: string }> };

// Shown inside the page; anything else downloads (a customer-sent file is untrusted).
const INLINE_TYPES = /^(image\/(jpeg|png|webp)|audio\/|video\/|application\/pdf$)/;

/**
 * GET /api/conversations/:id/messages/:messageId/media
 * The only way chat media is served: conversation access is checked on every request.
 * Inbound media is copied from Meta on first view if the job tick has not done it yet.
 */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id, messageId } = await params;
    await requireConversationAccess(id, "read");

    const notFound = new ApiError("NOT_FOUND", "File not found.", 404);
    const message = await prisma.conversationMessage.findFirst({ where: { id: messageId, conversationId: id }, select: { id: true } });
    if (!message) throw notFound;

    let media;
    try {
      media = await ensureMessageMedia(message.id);
    } catch {
      throw new ApiError("NOT_FOUND", "This file could not be downloaded from WhatsApp (it may have expired).", 404);
    }
    if (!media) throw notFound;

    const stream = await getStorage(media.driver).get(media.storageKey);
    if (!stream) throw notFound;

    const inline = INLINE_TYPES.test(media.mimeType);
    return new Response(stream, {
      headers: {
        "Content-Type": media.mimeType,
        "Content-Length": String(media.sizeBytes),
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(media.fileName)}`,
        // Access is re-checked on every view; the file itself never changes.
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
