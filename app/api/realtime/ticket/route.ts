import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import { NextResponse } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError } from "@/lib/api-response";
import { createTicket, validSecret } from "@/lib/realtime/ticket";
import { rateLimit } from "@/features/integrations/core/rate-limit";
import { requireChatUser } from "@/features/chat/server/chat-access";

/**
 * POST /api/realtime/ticket — a 60-second, single-use pass to open the real-time connection.
 * Checks the normal sign-in session (and that the account is active) every time, so a signed-out
 * or deactivated person cannot renew their connection (the real-time server drops it ≤10 min).
 *
 * `url`: where the browser connects. Empty in production = same site (nginx forwards /socket.io/).
 */
export async function POST(request: Request) {
  try {
    requireBrowserOrigin(request);
    const actor = await requireChatUser();
    const secret = process.env.REALTIME_SECRET;
    if (!validSecret(secret)) throw new ApiError("BAD_REQUEST", "Real-time updates are not set up on this server.", 503);
    if (!rateLimit(`realtime-ticket:${actor.id}`, 40, 10 * 60_000)) throw new ApiError("RATE_LIMITED", "Too many connection attempts.", 429);

    const ticket = createTicket({ sub: actor.id, admin: actor.seesEveryone, branches: actor.chatBranches }, secret);
    const url = process.env.REALTIME_PUBLIC_URL || (process.env.NODE_ENV === "production" ? "" : "http://127.0.0.1:3001");
    return NextResponse.json({ success: true, data: { ticket, url } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
