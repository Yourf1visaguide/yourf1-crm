import type { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { readJson, routeId } from "@/features/client-profile/server/route-helpers";
import { urgentPrepInput } from "@/features/teaching/schemas";
import { sendUrgentPrep } from "@/features/teaching/server/enrollment";

type Context = { params: Promise<{ id: string }> };

/** POST /api/clients/:id/teaching/urgent?lead= — Filing pings the student's teacher ("Urgent prep"). */
export async function POST(request: NextRequest, { params }: Context) {
  try {
    const clientId = routeId((await params).id);
    const leadId = routeId(request.nextUrl.searchParams.get("lead") ?? undefined, "Lead");
    const result = await sendUrgentPrep(clientId, leadId, urgentPrepInput.parse(await readJson(request)));
    return successResponse(result, { message: "The teacher has been alerted.", status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
