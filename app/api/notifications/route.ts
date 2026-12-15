import { REALTIME_EVENTS } from "@/lib/realtime/events";
import { publishToUsers } from "@/lib/realtime/publish";
import { readJson } from "@/lib/http/read-body";
import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { notificationActionSchema, notificationListQuerySchema } from "@/features/notifications/schemas";
import {
  applyNotificationAction,
  listNotifications,
  requireNotificationUser,
} from "@/features/notifications/server/notification-service";

/** GET /api/notifications?state=&category=&search=&priorityOnly=&cursor= — my notifications. */
export async function GET(request: NextRequest) {
  try {
    const user = await requireNotificationUser();
    const query = notificationListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return successResponse(await listNotifications(user.id, query));
  } catch (error) {
    return handleApiError(error);
  }
}

/** PATCH /api/notifications — read / unread / archive / unarchive / clear / delete (mine only). */
export async function PATCH(request: NextRequest) {
  try {
    const user = await requireNotificationUser();

    const body = await readJson(request);

    const action = notificationActionSchema.parse(body);
    const changed = await applyNotificationAction(user.id, action);
    if (changed) await publishToUsers([user.id], REALTIME_EVENTS.notificationsChanged, {});
    return successResponse({ changed });
  } catch (error) {
    return handleApiError(error);
  }
}
