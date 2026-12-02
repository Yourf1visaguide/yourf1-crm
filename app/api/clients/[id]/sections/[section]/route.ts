import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { isEditableSection } from "@/features/client-profile/schemas";
import { saveSection } from "@/features/client-profile/server/profile-sections";
import { readJson, routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string; section: string }> };

/**
 * PATCH /api/clients/:id/sections/:section — save one profile section
 * (personal, family, plan, education, tests, work, identity). Body: { version, data }.
 * Permission per section, profile access, active branch and "nobody saved in between" are checked.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id, section } = await params;
    if (!isEditableSection(section)) throw new ApiError("NOT_FOUND", "Section not found.", 404);
    const result = await saveSection(routeId(id), section, await readJson(request));
    return successResponse(result, { message: result.changed ? "Saved." : "No changes to save." });
  } catch (error) {
    return handleApiError(error);
  }
}
