import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, successResponse } from "@/lib/api-response";
import { getAccessibleBranchIds } from "@/lib/auth/branch-access";
import { requirePermission } from "@/lib/auth/require-permission";
import { resolveRequestBranchContext } from "@/lib/auth/resolve-branch-context";
import { resolveDateRange } from "@/lib/date-range";
import { optionalParam } from "@/features/client-profile/server/route-helpers";
import { ROSTER_SEARCH_LIMIT } from "@/features/teaching/schemas";
import { loadRoster, loadToday } from "@/features/teaching/server/roster";

/** GET /api/teaching — the roster (or ?view=today, or ?student=<id> for one sprint). Teacher: own students; Admin: branch. */
export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("TEACHING_READ");
    const branch = await resolveRequestBranchContext(request, actor);
    const params = request.nextUrl.searchParams;
    // "Today's class": every sprint running today (teacher: own students; Admin: the branch).
    if (params.get("view") === "today") return successResponse(await loadToday(actor, branch.branchIds));
    const range = resolveDateRange({ from: params.get("from"), to: params.get("to") });
    const page = z.coerce.number().int().min(1).max(1000).parse(params.get("page") ?? 1);
    const student = optionalParam(request, "student") ?? undefined;
    const search = z.string().trim().max(ROSTER_SEARCH_LIMIT).parse(params.get("search") ?? "");
    // Notification links can open an assigned student in another accessible branch.
    return successResponse(await loadRoster(actor, student ? getAccessibleBranchIds(actor) : branch.branchIds, range, page, student, search));
  } catch (error) {
    return handleApiError(error);
  }
}
