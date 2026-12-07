import type { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { performanceScope } from "@/features/call-performance/server/performance-access";
import { listTeam } from "@/features/call-performance/server/performance-queries";

/** GET /api/call-performance?from=&to= — every telecaller of the selected branch(es) with their numbers (Admin). */
export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("CALL_PERFORMANCE_READ_ALL");
    return successResponse(await listTeam(await performanceScope(request, actor)));
  } catch (error) {
    return handleApiError(error);
  }
}
