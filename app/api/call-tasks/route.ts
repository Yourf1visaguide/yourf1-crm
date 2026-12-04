import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { listMyCallTasks } from "@/features/lead-work/server/my-call-tasks";

/** GET /api/call-tasks — the signed-in telecaller's due and upcoming calls (only their own). */
export async function GET() {
  try {
    const actor = await requirePermission("TELECALLING_READ");
    return successResponse(await listMyCallTasks({ id: actor.id, branchId: actor.branchId ?? null }));
  } catch (error) {
    return handleApiError(error);
  }
}
