import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { readJson } from "@/features/client-profile/server/route-helpers";
import { rateLimit } from "@/features/integrations/core/rate-limit";
import { sendMessageSchema } from "@/features/chat/schemas";
import { requireChatUser } from "@/features/chat/server/chat-access";
import { sendMessage } from "@/features/chat/server/chat-service";

/** POST /api/chat/messages — send (idempotent: the browser's message id makes retries safe). */
export async function POST(request: NextRequest) {
  try {
    const actor = await requireChatUser();
    if (!rateLimit(`chat-send:${actor.id}`, 60, 60_000)) throw new ApiError("RATE_LIMITED", "You are sending messages too fast. Wait a moment.", 429);
    const input = sendMessageSchema.parse(await readJson(request));
    return successResponse(await sendMessage(actor, input));
  } catch (error) {
    return handleApiError(error);
  }
}
