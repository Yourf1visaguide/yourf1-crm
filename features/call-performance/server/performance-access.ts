import "server-only";

import type { NextRequest } from "next/server";
import { z } from "zod";

import { ApiError } from "@/lib/api-error";
import { getAccessibleBranchIds } from "@/lib/auth/branch-access";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import { resolveDateRange } from "@/lib/date-range";

import type { PerformanceScope } from "./performance-queries";

type Actor = Awaited<ReturnType<typeof requirePermission>>;

/**
 * Who is looking: Admin (CALL_PERFORMANCE_READ_ALL) sees every telecaller; a telecaller
 * (CALL_PERFORMANCE_READ_OWN) sees only themself. Anyone else gets 403.
 */
export async function requirePerformanceViewer(): Promise<{ actor: Actor; seesAll: boolean }> {
  try {
    return { actor: await requirePermission("CALL_PERFORMANCE_READ_ALL"), seesAll: true };
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "FORBIDDEN") throw error;
    return { actor: await requirePermission("CALL_PERFORMANCE_READ_OWN"), seesAll: false };
  }
}

const dateParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .catch(null);

function officeDayStart(day: string) {
  return new Date(`${day}T00:00:00.000+05:30`);
}

/**
 * Branch (header selector, x-branch-id) and dates (?from=&to=, office days, default last 7 days)
 * for this request. A branch the actor may not see is refused by resolveRequestBranchContext.
 */
export async function performanceScope(request: NextRequest, actor: Actor): Promise<PerformanceScope> {
  const params = request.nextUrl.searchParams;
  const range = resolveDateRange({ from: dateParam.parse(params.get("from")), to: dateParam.parse(params.get("to")) });
  const branchContext = await resolveRequestBranchContext(request, actor);
  const toExclusive = officeDayStart(range.to);
  toExclusive.setUTCDate(toExclusive.getUTCDate() + 1);
  return {
    from: officeDayStart(range.from),
    toExclusive,
    // One selected branch, or (All branches) every branch this person may see; null = all.
    branchIds: branchContext.branchId ? [branchContext.branchId] : getAccessibleBranchIds(actor),
  };
}
