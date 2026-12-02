import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { listBranchesForManagement } from "@/features/branches/queries/branch-queries";

/** GET /api/branches/manage - every branch with counts, for the branch management page. */
export async function GET() {
  try {
    await requirePermission("BRANCH_UPDATE");

    const result = await listBranchesForManagement();

    return successResponse(result, { message: "Branches fetched successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
