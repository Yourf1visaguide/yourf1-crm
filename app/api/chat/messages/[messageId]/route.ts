import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { readJson } from "@/features/client-profile/server/route-helpers";
import { editMessageSchema } from "@/features/chat/schemas";
import { requireChatUser } from "@/features/chat/server/chat-access";
import { deleteMessage, editMessage } from "@/features/chat/server/chat-service";

type RouteContext = { params: Promise<{ messageId: string }> };

function messageId(value: string) {
  // Message ids are UUIDs made by the browser.
  return /^[0-9a-f-]{36}$/i.test(value) ? value : "invalid";
}

/** PATCH /api/chat/messages/:id — edit my own message (within 24 hours). */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const actor = await requireChatUser();
    const { body } = editMessageSchema.parse(await readJson(request));
    return successResponse(await editMessage(actor, messageId((await params).messageId), body));
  } catch (error) {
    return handleApiError(error);
  }
}

/** DELETE /api/chat/messages/:id — delete my own message for everyone. */
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    requireBrowserOrigin(_request);
    const actor = await requireChatUser();
    return successResponse(await deleteMessage(actor, messageId((await params).messageId)));
  } catch (error) {
    return handleApiError(error);
  }
}
