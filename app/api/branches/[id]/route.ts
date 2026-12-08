import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import { readJson } from "@/lib/http/read-body";
import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { getBranchDetail } from "@/features/branches/queries/branch-queries";
import { branchFormSchema } from "@/features/branches/schemas/branch-schema";
import { deleteEmptyBranch, updateBranch } from "@/features/branches/services/branch-service";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/branches/:id - full details for the view/edit sheets. */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    await requirePermission("BRANCH_UPDATE");
    const { id } = await params;

    const branch = await getBranchDetail(id);
    if (!branch) throw new ApiError("NOT_FOUND", "Branch not found.", 404);

    return successResponse(branch, { message: "Branch fetched successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}

/** DELETE /api/branches/:id - only an empty branch (admins). */
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    requireBrowserOrigin(_request);
    const actor = await requirePermission("BRANCH_DELETE");
    const { id } = await params;

    const result = await deleteEmptyBranch(id, actor);

    return successResponse(result, { message: "Branch deleted." });
  } catch (error) {
    return handleApiError(error);
  }
}

/** PATCH /api/branches/:id - edit details (refused while the branch is inactive). */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const actor = await requirePermission("BRANCH_UPDATE");
    const { id } = await params;

    const body = await readJson(request);

    const data = branchFormSchema.parse(body);
    const branch = await updateBranch(id, data, actor);

    return successResponse(branch, { message: "Branch updated successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
