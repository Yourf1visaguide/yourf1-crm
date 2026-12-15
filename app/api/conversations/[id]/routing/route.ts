import { readJson } from "@/lib/http/read-body";
import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { requireConversationAccess } from "@/features/conversations/server/conversation-access";
import { clearRouting, routeConversation } from "@/features/conversations/server/conversation-internal";
import { routeConversationSchema } from "@/features/conversations/schemas/conversation-schemas";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/conversations/:id/routing — route to Filing / Teaching / Finance with a question (Reception + Admin). */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const access = await requireConversationAccess(id, "route");
    const { department, question } = routeConversationSchema.parse(await readJson(request));
    await routeConversation(access, department, question);
    return successResponse({ id, department }, { message: "Chat routed." });
  } catch (error) {
    return handleApiError(error);
  }
}

/** DELETE /api/conversations/:id/routing — done with the department (it no longer sees the chat). */
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const access = await requireConversationAccess(id, "route");
    await clearRouting(access);
    return successResponse({ id }, { message: "Routing cleared." });
  } catch (error) {
    return handleApiError(error);
  }
}
