import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { optionalParam, routeId } from "@/features/client-profile/server/route-helpers";
import { requireChatUser } from "@/features/chat/server/chat-access";
import { getThread } from "@/features/chat/server/chat-service";

type RouteContext = { params: Promise<{ userId: string }> };

/** GET /api/chat/with/:userId[?before=messageId] — messages with one colleague (newest page). */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const actor = await requireChatUser();
    const partnerId = routeId((await params).userId, "Person");
    return successResponse(await getThread(actor, partnerId, optionalParam(request, "before")));
  } catch (error) {
    return handleApiError(error);
  }
}
