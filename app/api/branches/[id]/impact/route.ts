import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { getBranchDeletionImpact } from "@/features/branches/queries/branch-queries";
import type { PublicBranchDeletionImpact } from "@/features/branches/types";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/branches/:id/impact - what deleting this branch would touch (admins). */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    await requirePermission("BRANCH_DELETE");
    const { id } = await params;

    const impact = await getBranchDeletionImpact(id);
    if (!impact) throw new ApiError("NOT_FOUND", "Branch not found.", 404);

    // The internal letterhead file id is not sent to the client.
    const publicImpact: PublicBranchDeletionImpact = {
      branchId: impact.branchId,
      name: impact.name,
      branchCode: impact.branchCode,
      isActive: impact.isActive,
      canDelete: impact.canDelete,
      blockers: impact.blockers,
      extraAccessGrants: impact.extraAccessGrants,
    };

    return successResponse(publicImpact, { message: "Branch impact fetched successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
