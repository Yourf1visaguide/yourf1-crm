import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { getAccessibleBranchIds } from "@/lib/auth/branch-access";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import { listFixedIssues, listOpenIssues } from "@/features/office-reports/services/office-report-service";

/**
 * GET /api/office-reports/issues?status=open|fixed — office issues of the selected branch (or all
 * the viewer may see). "fixed" = resolved in the last 30 days, with how and by whom.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("OFFICE_REPORT_READ");
    const branchContext = await resolveRequestBranchContext(request, actor);
    const scope = { branchId: branchContext.branchId, accessibleBranchIds: getAccessibleBranchIds(actor) };
    const fixed = request.nextUrl.searchParams.get("status") === "fixed";
    return successResponse(fixed ? await listFixedIssues(scope) : await listOpenIssues(scope));
  } catch (error) {
    return handleApiError(error);
  }
}
