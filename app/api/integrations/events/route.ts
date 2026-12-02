import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import {
  inboundEventListQuerySchema,
  listInboundEvents,
} from "@/features/integrations/events/inbound-event-queries";

/**
 * GET /api/integrations/events?status=&source=&page=&limit=
 * Admin-only (BRANCH_UPDATE): events span all branches, including unrouted ones with no branch.
 */
export async function GET(request: NextRequest) {
  try {
    await requirePermission("BRANCH_UPDATE");

    const query = inboundEventListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const result = await listInboundEvents(query);

    return successResponse(result);
  } catch (error) {
    return handleApiError(error);
  }
}
