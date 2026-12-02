import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { getClientProfile } from "@/features/client-profile/server/profile-queries";
import { sectionVersions } from "@/features/client-profile/server/profile-sections";
import { optionalParam, routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/clients/:id/profile?lead=<leadId> — the profile for the signed-in person: only the
 * leads and sections they may see, their rules, and the versions of sections they may edit.
 */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    const profile = await getClientProfile(id, optionalParam(request, "lead"));
    const versions = await sectionVersions(id, profile.selectedLeadId, profile.rules);
    return successResponse({ ...profile, versions });
  } catch (error) {
    return handleApiError(error);
  }
}
