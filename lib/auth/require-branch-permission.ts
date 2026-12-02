import "server-only";

import type { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { isReadPermission, type Permission } from "./permissions";
import { requirePermission } from "./require-permission";
import { resolveRequestBranchContext } from "./resolve-branch-context";

/**
 * Permission + branch (x-branch-id header) in one call.
 * Write permissions are refused in an inactive branch, for admins too.
 * In "All branches" mode the service must still check the target branch.
 */
export async function requireBranchPermission(
  permission: Permission,
  request: NextRequest,
) {
  const actor = await requirePermission(permission);
  const branchContext = await resolveRequestBranchContext(request, actor);

  if (
    !isReadPermission(permission) &&
    branchContext.mode === "SINGLE" &&
    !branchContext.isActive
  ) {
    throw new ApiError(
      "BRANCH_READ_ONLY",
      "This branch is inactive. Its data is read-only.",
      403,
    );
  }

  return { actor, branchContext };
}
