import { handleApiError, successResponse } from "@/lib/api-response";
import { ApiError } from "@/lib/api-error";
import { requirePermission } from "@/lib/auth/require-permission";
import { getOfficeToday } from "@/features/office-reports/services/office-report-service";

/** GET /api/office-reports/today — today's morning / evening report of MY office and what is due. */
export async function GET() {
  try {
    const actor = await requirePermission("OFFICE_REPORT_READ");
    // Reports always belong to the person's own office (primary branch).
    if (!actor.branchId) throw new ApiError("FORBIDDEN", "Your account has no primary branch, so it has no office reports.", 403);
    return successResponse(await getOfficeToday(actor.branchId));
  } catch (error) {
    return handleApiError(error);
  }
}
