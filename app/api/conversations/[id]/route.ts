import { readJson } from "@/lib/http/read-body";
import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/audit";
import { requireConversationAccess } from "@/features/conversations/server/conversation-access";
import { publishInboxChange } from "@/features/conversations/server/inbox-realtime";
import { stopReplyClock } from "@/features/conversations/server/inbox-sla";
import { getConversationDetail } from "@/features/conversations/server/conversation-queries";
import { updateConversationSchema } from "@/features/conversations/schemas/conversation-schemas";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/conversations/:id — header details, 24-hour window, whether sending is possible. */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const { canReply, canRoute } = await requireConversationAccess(id, "read");

    return successResponse(await getConversationDetail(id, { canReply, canRoute }));
  } catch (error) {
    return handleApiError(error);
  }
}

/** PATCH /api/conversations/:id — close / reopen. */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const { actor } = await requireConversationAccess(id, "reply");

    const body = await readJson(request);
    const { status } = updateConversationSchema.parse(body);

    const changed = await prisma.$transaction(async (tx) => {
      const current = await tx.conversation.findUnique({ where: { id }, select: { status: true, clientId: true } });
      if (!current) throw new ApiError("NOT_FOUND", "Conversation not found.", 404);
      if (current.status === status) return false; // nothing changed, nothing to record

      await tx.conversation.update({
        where: { id },
        data: status === "CLOSED" ? { status, closedAt: new Date(), closedById: actor.id } : { status, closedAt: null, closedById: null },
      });
      // Closing = handled (e.g. the student only wrote "thanks"): no reply-time alert.
      if (status === "CLOSED") await stopReplyClock(tx, id);
      await writeAudit(tx, {
        actorId: actor.id,
        action: status === "CLOSED" ? "CONVERSATION_CLOSED" : "CONVERSATION_REOPENED",
        entityType: "Client",
        entityId: current.clientId,
        metadata: { conversationId: id, from: current.status, to: status },
      });
      return true;
    });
    if (changed) await publishInboxChange({ conversationId: id });

    return successResponse({ id, status }, { message: status === "CLOSED" ? "Conversation closed." : "Conversation reopened." });
  } catch (error) {
    return handleApiError(error);
  }
}
