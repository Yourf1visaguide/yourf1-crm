import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { branchStatusSchema } from "@/features/branches/schemas/branch-schema";
import { setBranchStatus } from "@/features/branches/services/branch-service";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/branches/:id/status
 * { active: true } or { active: false, reason } - admins only.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const actor = await requirePermission("BRANCH_DEACTIVATE");
    const { id } = await params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON body.", 400);
    }

    const input = branchStatusSchema.parse(body);
    const branch = await setBranchStatus(id, input, actor);

    return successResponse(branch, {
      message: input.active ? "Branch activated." : "Branch deactivated.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
