import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { runLeadAction } from "@/features/lead-work/server/lead-actions";
import { leadActionSchema } from "@/features/lead-work/schemas";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/leads/:id/actions — log call, schedule/update visit, assign, counselling status,
 * reject, convert, application status. Permission, assignment and branch are checked per action.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    if (!id || id.length > 64) throw new ApiError("NOT_FOUND", "Lead not found.", 404);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON request body.", 400);
    }

    const result = await runLeadAction(id, leadActionSchema.parse(body));
    return successResponse(result, { message: "Lead updated." });
  } catch (error) {
    return handleApiError(error);
  }
}
