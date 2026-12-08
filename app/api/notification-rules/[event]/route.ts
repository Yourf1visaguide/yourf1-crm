import { readJson } from "@/lib/http/read-body";
import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { isNotificationEventType } from "@/lib/notifications/catalogue";
import { notificationRuleInputSchema, saveNotificationRule } from "@/features/notifications/server/notification-rules";

type RouteContext = { params: Promise<{ event: string }> };

/** PUT /api/notification-rules/:event — change who receives one event (admin, audited). */
export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const actor = await requirePermission("NOTIFICATION_RULE_MANAGE");
    const { event } = await params;
    if (!isNotificationEventType(event)) throw new ApiError("NOT_FOUND", "Unknown notification type.", 404);

    const body = await readJson(request);

    await saveNotificationRule(event, notificationRuleInputSchema.parse(body), actor.id);
    return successResponse({ eventType: event }, { message: "Notification rule saved." });
  } catch (error) {
    return handleApiError(error);
  }
}
