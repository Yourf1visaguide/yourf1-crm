import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { performanceScope, requirePerformanceViewer } from "@/features/call-performance/server/performance-access";
import { getPerformanceDetail } from "@/features/call-performance/server/performance-queries";

type RouteContext = { params: Promise<{ userId: string }> };

/**
 * GET /api/call-performance/:userId?from=&to= — one telecaller's numbers, call alerts and calls.
 * "me" = yourself. A telecaller can only open "me"; Admin can open anyone.
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { actor, seesAll } = await requirePerformanceViewer();
    const { userId } = await params;
    const targetId = userId === "me" ? actor.id : userId;
    if (!targetId || targetId.length > 64) throw new ApiError("NOT_FOUND", "Not found.", 404);
    if (!seesAll && targetId !== actor.id) throw new ApiError("FORBIDDEN", "You can only see your own call performance.", 403);

    const detail = await getPerformanceDetail(targetId, await performanceScope(request, actor));
    if (!detail) throw new ApiError("NOT_FOUND", "Telecaller not found.", 404);
    return successResponse(detail);
  } catch (error) {
    return handleApiError(error);
  }
}
