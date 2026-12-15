import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { getAccessibleBranchIds, hasPermission } from "@/lib/auth/branch-access";
import { getRequestedBranchId, resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import { countOpenIssues } from "@/features/office-reports/services/office-report-service";
import { getNotificationSummary, requireNotificationUser } from "@/features/notifications/server/notification-service";
import { requireConversationListAccess } from "@/features/conversations/server/conversation-access";
import { countConversationsNeedingReply, countRoutedWaiting } from "@/features/conversations/server/conversation-queries";
import { departmentsOf } from "@/features/conversations/routing";
import { countActions } from "@/features/action-center/server/action-center";

/**
 * GET /api/notifications/summary — bell count + sidebar badges (polled by the client).
 * Section badges follow the header branch selector (x-branch-id).
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireNotificationUser();
    const summary = await getNotificationSummary(user.id, getRequestedBranchId(request));

    // Inbox badge = conversations waiting for a reply in the user's own inbox scope. Filing /
    // Teaching / Finance (routed chats only): chats routed to them and not answered yet.
    const repliesToStudents = hasPermission(user.roles, "CONVERSATION_READ_ALL") || hasPermission(user.roles, "CONVERSATION_READ_ASSIGNED");
    if (repliesToStudents || hasPermission(user.roles, "CONVERSATION_READ_ROUTED")) {
      try {
        const { where } = await requireConversationListAccess(request);
        summary.sections.INBOX = repliesToStudents
          ? await countConversationsNeedingReply(where)
          : await countRoutedWaiting(where, departmentsOf(user.roles));
      } catch (error) {
        // A branch the user cannot see in the selector: no inbox badge rather than an error.
        if (!(error instanceof ApiError)) throw error;
      }
    }

    // Resolve the same selector once for both badge queries.
    const canReadReports = hasPermission(user.roles, "OFFICE_REPORT_READ");
    const canReadActions = hasPermission(user.roles, "ACTION_CENTER_READ");
    const branchContext = canReadReports || canReadActions
      ? await resolveRequestBranchContext(request, user).catch((error) => {
          if (error instanceof ApiError) return null;
          throw error;
        })
      : null;

    // Reports badge = open office issues in the selected branch (or all the user may see).
    if (branchContext && canReadReports) {
      try {
        summary.sections.OFFICE_REPORTS = await countOpenIssues({ branchId: branchContext.branchId, accessibleBranchIds: getAccessibleBranchIds(user) });
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
      }
    }

    // Action center badge = open required actions of this person (same branch selector).
    if (branchContext && canReadActions) {
      try {
        summary.sections.ACTION_CENTER = await countActions(user, { branchIds: branchContext.branchIds });
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
      }
    }

    return successResponse(summary);
  } catch (error) {
    return handleApiError(error);
  }
}
