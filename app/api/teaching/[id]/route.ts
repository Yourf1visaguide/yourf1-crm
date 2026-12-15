import type { NextRequest } from "next/server";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { routeId, readJson } from "@/features/client-profile/server/route-helpers";
import { recordInput } from "@/features/teaching/schemas";
import { saveTeachingRecord } from "@/features/teaching/server/records";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission("TEACHING_RECORD");
    await saveTeachingRecord(actor, routeId((await params).id, "Enrollment"), recordInput.parse(await readJson(request)));
    return successResponse({ saved: true });
  } catch (error) {
    return handleApiError(error);
  }
}
