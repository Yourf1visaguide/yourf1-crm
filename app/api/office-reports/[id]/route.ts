import { NextRequest } from "next/server";

import {
  handleApiError,
  successResponse,
} from "@/lib/api-response";

import { ApiError } from "@/lib/api-error";
import { requirePermission } from "@/lib/auth/require-permission";
import { getAccessibleBranchIds } from "@/lib/auth/branch-access";

import { createOfficeReportSchema } from "@/features/office-reports/schemas/office-reports-schema";
import {
  getOfficeReportById,
  updateOfficeReport,
} from "@/features/office-reports/services/office-report-service";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(
  _request: NextRequest,
  { params }: RouteContext,
) {
  try {
    const actor = await requirePermission(
      "OFFICE_REPORT_READ",
    );

    const { id } = await params;

    // Another branch's report is reported as "not found".
    const report =
      await getOfficeReportById(id, getAccessibleBranchIds(actor));

    return successResponse(report, {
      message:
        "Office report fetched successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * PUT /api/office-reports/:id — correct today's report (Reception / Admin of that office).
 * Earlier reports are final. There is no DELETE: reports are a record.
 */
export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const actor = await requirePermission("OFFICE_REPORT_UPDATE");
    const { id } = await params;
    if (!id || id.length > 64) throw new ApiError("NOT_FOUND", "Office report not found.", 404);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON body.", 400);
    }
    // Same rules as a new report; the session itself cannot change.
    const data = createOfficeReportSchema.parse(body);
    const report = await updateOfficeReport(id, { generalNotes: data.generalNotes, checks: data.checks }, actor.id, getAccessibleBranchIds(actor));
    return successResponse(report, { message: "Office report corrected." });
  } catch (error) {
    return handleApiError(error);
  }
}
