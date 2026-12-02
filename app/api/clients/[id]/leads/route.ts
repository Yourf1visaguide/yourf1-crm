import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { newLeadSchema } from "@/features/client-profile/schemas";
import { startNewLead } from "@/features/client-profile/server/profile-new-lead";
import { readJson, routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/clients/:id/leads — start a new lead for a returning client (Reception + Admin).
 * Allowed only when the previous lead is closed (rejected, cold, or converted with a finished file).
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    const result = await startNewLead(id, newLeadSchema.parse(await readJson(request)));
    return successResponse(result, { message: "New lead started." });
  } catch (error) {
    return handleApiError(error);
  }
}
