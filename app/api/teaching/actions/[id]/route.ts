import type { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { routeId } from "@/features/client-profile/server/route-helpers";
import { completeTeachingTask } from "@/features/teaching/server/tasks";

/** PATCH /api/teaching/actions/:id — "Mark done" on a Teaching action (only its assignee, or Admin). */
export async function PATCH(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission("ACTION_CENTER_READ");
    return successResponse(await completeTeachingTask(actor, routeId((await params).id, "Action")));
  } catch (error) {
    return handleApiError(error);
  }
}
