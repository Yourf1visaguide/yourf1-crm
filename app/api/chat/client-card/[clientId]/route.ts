import { handleApiError, successResponse } from "@/lib/api-response";
import { routeId } from "@/features/client-profile/server/route-helpers";
import { requireChatUser } from "@/features/chat/server/chat-access";
import { clientCard } from "@/features/chat/server/chat-service";

type RouteContext = { params: Promise<{ clientId: string }> };

/**
 * GET /api/chat/client-card/:clientId — small card for a client-profile link pasted in chat.
 * Uses the normal profile access rules: someone who may not open the client sees "restricted".
 */
export async function GET(_request: Request, { params }: RouteContext) {
  try {
    await requireChatUser();
    return successResponse(await clientCard(routeId((await params).clientId)));
  } catch (error) {
    return handleApiError(error);
  }
}
