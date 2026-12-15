import type { NextRequest } from "next/server";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { routeId, readJson } from "@/features/client-profile/server/route-helpers";
import { sprintStatusInput } from "@/features/teaching/schemas";
import { setSprintStatus } from "@/features/teaching/server/enrollment";

/** Stop a sprint (the student's teacher or Admin) or resume it (Admin only). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission("TEACHING_RECORD");
    const input = sprintStatusInput.parse(await readJson(request));
    return successResponse(await setSprintStatus(actor, routeId((await params).id, "Enrollment"), input));
  } catch (error) {
    return handleApiError(error);
  }
}
