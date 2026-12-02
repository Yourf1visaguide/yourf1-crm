import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { listNotificationRules } from "@/features/notifications/server/notification-rules";

/** GET /api/notification-rules — who receives each notification (admin). */
export async function GET() {
  try {
    await requirePermission("NOTIFICATION_RULE_MANAGE");
    return successResponse(await listNotificationRules());
  } catch (error) {
    return handleApiError(error);
  }
}
