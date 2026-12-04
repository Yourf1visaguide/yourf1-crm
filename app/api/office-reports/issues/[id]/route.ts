import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { getAccessibleBranchIds } from "@/lib/auth/branch-access";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveOfficeIssueSchema } from "@/features/office-reports/schemas/office-reports-schema";
import { resolveOfficeIssue } from "@/features/office-reports/services/office-report-service";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/office-reports/issues/:id — mark an office issue as fixed (Reception / Admin, audited). */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const actor = await requirePermission("OFFICE_REPORT_UPDATE");
    const { id } = await params;
    if (!id || id.length > 64) throw new ApiError("NOT_FOUND", "Issue not found.", 404);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON body.", 400);
    }
    const { note } = resolveOfficeIssueSchema.parse(body);
    return successResponse(await resolveOfficeIssue(id, note, actor.id, getAccessibleBranchIds(actor)), { message: "Issue resolved." });
  } catch (error) {
    return handleApiError(error);
  }
}
