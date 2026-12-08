import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { readJson, routeId } from "@/features/client-profile/server/route-helpers";
import { updateRequirementSchema } from "@/features/documents/schemas";
import { deleteRequirement, updateRequirement } from "@/features/documents/server/requirement-service";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/settings/documents/:id — rename, alert on/off, switch off (Admin, audited). */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id, "Document");
    return successResponse(await updateRequirement(id, updateRequirementSchema.parse(await readJson(request))), { message: "Saved." });
  } catch (error) {
    return handleApiError(error);
  }
}

/** DELETE /api/settings/documents/:id — remove from the list (existing checklists keep their copy). */
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    requireBrowserOrigin(_request);
    const id = routeId((await params).id, "Document");
    return successResponse(await deleteRequirement(id), { message: "Removed from the list." });
  } catch (error) {
    return handleApiError(error);
  }
}
