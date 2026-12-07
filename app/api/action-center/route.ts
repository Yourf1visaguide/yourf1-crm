import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import { loadActionCenter } from "@/features/action-center/server/action-center";

/**
 * GET /api/action-center — the signed-in person's required actions (calls, documents, follow-ups,
 * office issues). Follows the header branch selector (x-branch-id). Read-only.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("ACTION_CENTER_READ");
    const branch = await resolveRequestBranchContext(request, actor);
    return successResponse(await loadActionCenter(actor, { branchIds: branch.branchIds }));
  } catch (error) {
    return handleApiError(error);
  }
}
