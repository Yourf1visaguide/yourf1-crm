import { handleApiError, successResponse } from "@/lib/api-response";
import { requireChatUser } from "@/features/chat/server/chat-access";
import { listChats } from "@/features/chat/server/chat-service";

/** GET /api/chat — colleagues I can chat with, last message and unread count. */
export async function GET() {
  try {
    return successResponse(await listChats(await requireChatUser()));
  } catch (error) {
    return handleApiError(error);
  }
}
