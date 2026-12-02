import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/audit";
import { requireConversationAccess } from "@/features/conversations/server/conversation-access";
import { getConversationDetail } from "@/features/conversations/server/conversation-queries";
import { updateConversationSchema } from "@/features/conversations/schemas/conversation-schemas";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/conversations/:id — header details, 24-hour window, whether sending is possible. */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const { canReply } = await requireConversationAccess(id, "read");

    return successResponse(await getConversationDetail(id, canReply));
  } catch (error) {
    return handleApiError(error);
  }
}

/** PATCH /api/conversations/:id — close / reopen. */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const { actor } = await requireConversationAccess(id, "reply");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON request body.", 400);
    }
    const { status } = updateConversationSchema.parse(body);

    await prisma.$transaction(async (tx) => {
      const current = await tx.conversation.findUnique({ where: { id }, select: { status: true, clientId: true } });
      if (!current) throw new ApiError("NOT_FOUND", "Conversation not found.", 404);
      if (current.status === status) return; // nothing changed, nothing to record

      await tx.conversation.update({
        where: { id },
        data: status === "CLOSED" ? { status, closedAt: new Date(), closedById: actor.id } : { status, closedAt: null, closedById: null },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: status === "CLOSED" ? "CONVERSATION_CLOSED" : "CONVERSATION_REOPENED",
        entityType: "Client",
        entityId: current.clientId,
        metadata: { conversationId: id, from: current.status, to: status },
      });
    });

    return successResponse({ id, status }, { message: status === "CLOSED" ? "Conversation closed." : "Conversation reopened." });
  } catch (error) {
    return handleApiError(error);
  }
}
