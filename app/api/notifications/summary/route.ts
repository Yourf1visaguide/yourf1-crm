import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { hasPermission } from "@/lib/auth/branch-access";
import { getRequestedBranchId } from "@/lib/auth/resolve-branch-context";
import { getNotificationSummary, requireNotificationUser } from "@/features/notifications/server/notification-service";
import { requireConversationListAccess } from "@/features/conversations/server/conversation-access";
import { countConversationsNeedingReply } from "@/features/conversations/server/conversation-queries";

/**
 * GET /api/notifications/summary — bell count + sidebar badges (polled by the client).
 * Section badges follow the header branch selector (x-branch-id).
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireNotificationUser();
    const summary = await getNotificationSummary(user.id, getRequestedBranchId(request));

    // Inbox badge = conversations waiting for a reply in the user's own inbox scope.
    if (hasPermission(user.roles, "CONVERSATION_READ_ALL") || hasPermission(user.roles, "CONVERSATION_READ_ASSIGNED")) {
      try {
        const { where } = await requireConversationListAccess(request);
        summary.sections.INBOX = await countConversationsNeedingReply(where);
      } catch (error) {
        // A branch the user cannot see in the selector: no inbox badge rather than an error.
        if (!(error instanceof ApiError)) throw error;
      }
    }

    return successResponse(summary);
  } catch (error) {
    return handleApiError(error);
  }
}
