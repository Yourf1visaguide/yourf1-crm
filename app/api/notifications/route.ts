import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON request body.", 400);
    }

    const action = notificationActionSchema.parse(body);
    const changed = await applyNotificationAction(user.id, action);
    return successResponse({ changed });
  } catch (error) {
    return handleApiError(error);
  }
}
