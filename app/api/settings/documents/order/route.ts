import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { readJson } from "@/features/client-profile/server/route-helpers";
import { reorderRequirementsSchema } from "@/features/documents/schemas";
import { reorderRequirements } from "@/features/documents/server/requirement-service";

/** PUT /api/settings/documents/order — new order of one visa type's list (Admin). */
export async function PUT(request: NextRequest) {
  try {
    const { applicationType, ids } = reorderRequirementsSchema.parse(await readJson(request));
    return successResponse(await reorderRequirements(applicationType, ids));
  } catch (error) {
    return handleApiError(error);
  }
}
