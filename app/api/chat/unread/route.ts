import { handleApiError, successResponse } from "@/lib/api-response";
import { requireChatUser } from "@/features/chat/server/chat-access";
import { chatUnreadTotal } from "@/features/chat/server/chat-service";

/** GET /api/chat/unread — the sidebar number (+ my id, so alerts skip my own messages). */
export async function GET() {
  try {
    const actor = await requireChatUser();
    return successResponse({ unread: await chatUnreadTotal(actor), me: actor.id });
  } catch (error) {
    return handleApiError(error);
  }
}
