import { NextRequest } from "next/server";
import { z } from "zod";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { snoozeCallTask } from "@/features/lead-work/server/my-call-tasks";

type RouteContext = { params: Promise<{ id: string }> };

const bodySchema = z.object({ action: z.literal("snooze") }).strict();

/** PATCH /api/call-tasks/:id — snooze one of my due calls (limited; never delays escalation). */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    // A snooze is a write for the telecaller's own task (LEAD_UPDATE is what logging a call needs).
    const actor = await requirePermission("LEAD_UPDATE");
    const { id } = await params;
    if (!id || id.length > 64) throw new ApiError("NOT_FOUND", "Call not found.", 404);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON request body.", 400);
    }
    bodySchema.parse(body);

    return successResponse(await snoozeCallTask(id, actor.id), { message: "Snoozed." });
  } catch (error) {
    return handleApiError(error);
  }
}
