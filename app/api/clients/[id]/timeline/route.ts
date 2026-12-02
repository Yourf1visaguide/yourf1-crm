import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { getTimeline } from "@/features/client-profile/server/profile-timeline";
import { optionalParam, routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/clients/:id/timeline?lead=<leadId> (no lead = every lead this person can see). */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    return successResponse(await getTimeline(id, optionalParam(request, "lead")));
  } catch (error) {
    return handleApiError(error);
  }
}
