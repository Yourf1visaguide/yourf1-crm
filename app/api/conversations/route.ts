import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { requireConversationListAccess } from "@/features/conversations/server/conversation-access";
import { listConversations } from "@/features/conversations/server/conversation-queries";
import { conversationListQuerySchema } from "@/features/conversations/schemas/conversation-schemas";

/**
 * GET /api/conversations?search=&filter=all|needs_reply|open|closed&page=
 * Branch from the x-branch-id header; assigned-only users see their leads' conversations.
 */
export async function GET(request: NextRequest) {
  try {
    const { where } = await requireConversationListAccess(request);
    const query = conversationListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));

    return successResponse(await listConversations(query, where));
  } catch (error) {
    return handleApiError(error);
  }
}
