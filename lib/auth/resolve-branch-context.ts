import "server-only";

import { ApiError } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";
import { assertCanAccessBranch, hasPermission, type BranchAccessActor } from "@/lib/auth/branch-access";
import { PERMISSIONS } from "@/lib/auth/permissions";
import type { NextRequest } from "next/server";

// isActive false = the branch can be read but not changed.
export type BranchContext =
  | { mode: "SINGLE"; branchId: string; branchIds: string[]; isActive: boolean }
  | { mode: "ALL"; branchId: null; branchIds: null };

export async function resolveBranchContext(actor: BranchAccessActor, requestedBranchId: string | null): Promise<BranchContext> {
  if (requestedBranchId === "all") {
    if (!hasPermission(actor.roles, PERMISSIONS.BRANCH_ACCESS_ALL)) throw new ApiError("FORBIDDEN", "You are not allowed to view data across all branches.", 403);
    return { mode: "ALL", branchId: null, branchIds: null };
  }
  const branchId = requestedBranchId ?? actor.branchId;
  if (!branchId) throw new ApiError("FORBIDDEN", "Your account does not have a primary branch assigned.", 403);
  assertCanAccessBranch(actor, branchId);
  // Inactive branches are allowed here (read-only); writes check isActive.
  const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { isActive: true } });
  if (!branch) throw new ApiError("BAD_REQUEST", "The selected branch does not exist.", 400);
  return { mode: "SINGLE", branchId, branchIds: [branchId], isActive: branch.isActive };
}

/** Resolve branch context from the client header. Call only after authenticating the actor. */
export function getRequestedBranchId(request: NextRequest): string | null {
  const value = request.headers.get("x-branch-id");
  return value?.trim() || null;
}

export async function resolveRequestBranchContext(request: NextRequest, actor: BranchAccessActor): Promise<BranchContext> {
  return resolveBranchContext(actor, getRequestedBranchId(request));
}
