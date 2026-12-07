import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { readJson } from "@/features/client-profile/server/route-helpers";
import { createRequirementSchema } from "@/features/documents/schemas";
import { createRequirement, listRequirements } from "@/features/documents/server/requirement-service";

/** GET /api/settings/documents — the document list of both visa types (Admin). */
export async function GET() {
  try {
    return successResponse(await listRequirements());
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST /api/settings/documents — add a document to a visa type's list (Admin, audited). */
export async function POST(request: NextRequest) {
  try {
    const created = await createRequirement(createRequirementSchema.parse(await readJson(request)));
    return successResponse(created, { message: "Document added." });
  } catch (error) {
    return handleApiError(error);
  }
}
