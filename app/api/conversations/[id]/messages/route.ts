import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { errorResponse, handleApiError, successResponse } from "@/lib/api-response";
import { rateLimit } from "@/features/integrations/core/rate-limit";
import { requireConversationAccess } from "@/features/conversations/server/conversation-access";
import { getMessagePage } from "@/features/conversations/server/conversation-queries";
import { messagePageQuerySchema, sendMessageBodySchema } from "@/features/conversations/schemas/conversation-schemas";
import { SendWhatsAppError, sendWhatsAppMessage } from "@/features/messaging/send-whatsapp-message";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/conversations/:id/messages?before=<messageId> — newest page first, oldest-first order. */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    await requireConversationAccess(id, "read");
    const query = messagePageQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));

    return successResponse(await getMessagePage(id, query.before, query.limit));
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST /api/conversations/:id/messages — reply on WhatsApp (text, file, buttons, template). */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const { actor, conversation } = await requireConversationAccess(id, "reply");

    // Generous for a person, stops runaway scripts or stuck buttons.
    if (!rateLimit(`wa-send:${actor.id}`, 30, 60_000)) {
      throw new ApiError("RATE_LIMITED", "Too many messages in a minute. Please wait a moment.", 429);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON request body.", 400);
    }
    const input = sendMessageBodySchema.parse(body);

    const result = await sendWhatsAppMessage({
      to: { clientId: conversation.clientId },
      content: input.content,
      sender: { type: "user", userId: actor.id },
      // Scoped to the user so one person's key can never collide with another's.
      idempotencyKey: `inbox:${actor.id}:${input.idempotencyKey}`,
      replyToMessageId: input.replyToMessageId,
    });

    return successResponse(result, { message: result.duplicate ? "Already sent." : "Message sent.", status: 201 });
  } catch (error) {
    // Sending rules / WhatsApp errors come back with their own code and a plain-English message.
    if (error instanceof SendWhatsAppError) {
      return errorResponse({ code: error.code, message: error.message, details: { retryable: error.retryable } }, error.status);
    }
    return handleApiError(error);
  }
}
