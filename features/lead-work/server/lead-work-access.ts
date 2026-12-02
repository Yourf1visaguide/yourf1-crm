import "server-only";

import type { NextRequest } from "next/server";

import { isAdmin } from "@/lib/auth/admin-guard";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";

import { LEAD_WORK_CONFIG, type LeadWorkView } from "../views";

export type LeadWorkScope = {
  view: LeadWorkView;
  userId: string;
  // Admin: every assignee's leads. Others: only their own (telecalling / counselling).
  seesAll: boolean;
  // null = all branches (admin "All"); otherwise only this branch.
  branchId: string | null;
};

/**
 * Who sees what is decided HERE from the permission, never from the browser:
 * telecalling / counselling = my active assignments (admin: all); filing = converted leads of the
 * selected branch (which the user must have access to).
 */
export async function requireLeadWorkAccess(request: NextRequest, view: LeadWorkView): Promise<LeadWorkScope> {
  const actor = await requirePermission(LEAD_WORK_CONFIG[view].permission);
  const branch = await resolveRequestBranchContext(request, actor);
  return { view, userId: actor.id, seesAll: isAdmin(actor.roles), branchId: branch.branchId };
}
