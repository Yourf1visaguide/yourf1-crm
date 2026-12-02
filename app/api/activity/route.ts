import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import { activityQuerySchema, activitySummaryQuerySchema } from "@/features/activity/schemas";
import { getActivitySummary, listActivity, listActivityActors } from "@/features/activity/server/activity-queries";

/**
 * GET /api/activity — the audit log (admin: AUDIT_LOG_READ).
 * Branch = header selector (x-branch-id; "all" = every branch). Date range from the header filter.
 * ?actors=1 returns the people for the filter; ?summary=1 the numbers for the cards.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("AUDIT_LOG_READ");
    const params = request.nextUrl.searchParams;

    if (params.get("actors") === "1") return successResponse(await listActivityActors());

    const branch = await resolveRequestBranchContext(request, actor);
    const scope = { branchId: branch.branchId };
    const values = Object.fromEntries(params.entries());

    if (params.get("summary") === "1") {
      return successResponse(await getActivitySummary(activitySummaryQuerySchema.parse(values), scope));
    }
    return successResponse(await listActivity(activityQuerySchema.parse(values), scope));
  } catch (error) {
    return handleApiError(error);
  }
}
