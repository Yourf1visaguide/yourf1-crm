import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requireLeadWorkAccess } from "@/features/lead-work/server/lead-work-access";
import { listLeadWork } from "@/features/lead-work/server/lead-work-queries";
import { leadWorkListQuerySchema } from "@/features/lead-work/schemas";
import { isLeadWorkView } from "@/features/lead-work/views";

type RouteContext = { params: Promise<{ view: string }> };

/** GET /api/lead-work/:view (telecalling | counselling | filing) — one page + tab counts. */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { view } = await params;
    if (!isLeadWorkView(view)) throw new ApiError("NOT_FOUND", "Unknown section.", 404);

    const scope = await requireLeadWorkAccess(request, view);
    const query = leadWorkListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
    return successResponse(await listLeadWork(query, scope));
  } catch (error) {
    return handleApiError(error);
  }
}
