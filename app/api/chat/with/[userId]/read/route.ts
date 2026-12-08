import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import { handleApiError, successResponse } from "@/lib/api-response";
import { routeId } from "@/features/client-profile/server/route-helpers";
import { requireChatUser } from "@/features/chat/server/chat-access";
import { markRead } from "@/features/chat/server/chat-service";

type RouteContext = { params: Promise<{ userId: string }> };

/** POST /api/chat/with/:userId/read — I have seen this conversation (seen ticks for them). */
export async function POST(_request: Request, { params }: RouteContext) {
  try {
    requireBrowserOrigin(_request);
    const actor = await requireChatUser();
    return successResponse(await markRead(actor, routeId((await params).userId, "Person")));
  } catch (error) {
    return handleApiError(error);
  }
}
