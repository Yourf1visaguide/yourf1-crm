import "server-only";

import {
  Prisma,
  ROLES,
} from "@/prisma/generated/prisma/client";
import { PERMISSIONS, type Permission } from "./permissions";
import { ROLE_PERMISSIONS } from "./role-permission-mapping";
import { ApiError } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";

export type BranchAccessActor = {
  branchId: string | null;
  branchAccesses: {
    branchId: string;
  }[];
  roles: ROLES[];
};

/**
 * Checks whether one of the actor's roles grants a permission.
 */
export function hasPermission(
  roles: ROLES[],
  permission: Permission,
): boolean {
  return roles.some((role) =>
    ROLE_PERMISSIONS[role]?.includes(permission),
  );
}

/**
 * Returns:
 * - null: unrestricted access to all branches.
 * - string[]: only the listed branches are accessible.
 *
 * An empty array means no branch access.
 */
export function getAccessibleBranchIds(
  actor: BranchAccessActor,
): string[] | null {
  if (
    hasPermission(actor.roles, PERMISSIONS.BRANCH_ACCESS_ALL)
  ) {
    return null;
  }

  const branchIds = new Set<string>();

  if (actor.branchId) {
    branchIds.add(actor.branchId);
  }

  for (const access of actor.branchAccesses) {
    branchIds.add(access.branchId);
  }

  return [...branchIds];
}

/**
 * Throws unless the actor can see the branch
 * (primary branch, extra access, or all-branch permission).
 */
export function assertCanAccessBranch(
  actor: BranchAccessActor,
  branchId: string,
): void {
  const accessibleIds = getAccessibleBranchIds(actor);

  if (accessibleIds !== null && !accessibleIds.includes(branchId)) {
    throw new ApiError(
      "FORBIDDEN",
      "You do not have access to this branch.",
      403,
    );
  }
}

/**
 * Inactive branches are read-only for everyone, admins included.
 * Call before any create/update/delete of branch-owned data.
 */
export async function assertBranchWritable(
  branchId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  const branch = await db.branch.findUnique({
    where: { id: branchId },
    select: { isActive: true },
  });

  if (!branch) {
    throw new ApiError("NOT_FOUND", "Branch not found.", 404);
  }

  if (!branch.isActive) {
    throw new ApiError(
      "BRANCH_READ_ONLY",
      "This branch is inactive. Its data is read-only.",
      403,
    );
  }
}

/**
 * Validates that a branch exists and is active.
 */
export async function assertActiveBranch(
  tx: Prisma.TransactionClient,
  branchId: string,
) {
  const branch = await tx.branch.findFirst({
    where: {
      id: branchId,
      isActive: true,
    },
    select: {
      id: true,
    },
  });

  if (!branch) {
    throw new ApiError(
      "BAD_REQUEST",
      "Selected branch does not exist or is inactive.",
      400,
    );
  }
}