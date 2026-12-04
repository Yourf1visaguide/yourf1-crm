import { NextRequest } from "next/server";
import { z } from "zod";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { isSettingKey } from "@/lib/settings/registry";
import { listSettings, resetSetting, saveSetting } from "@/lib/settings/settings";

const branchId = z.string().min(1).max(64).nullable().default(null);

/** GET /api/settings?branchId= — settings as they apply to the company (no branchId) or one branch (admin). */
export async function GET(request: NextRequest) {
  try {
    await requirePermission("SETTINGS_MANAGE");
    const scope = branchId.parse(request.nextUrl.searchParams.get("branchId") || null);
    return successResponse(await listSettings(scope));
  } catch (error) {
    return handleApiError(error);
  }
}

// The value is checked against that setting's own rules in saveSetting().
const bodySchema = z.union([
  z.object({ key: z.string().max(100), branchId, value: z.unknown() }).strict(),
  z.object({ key: z.string().max(100), branchId, reset: z.literal(true) }).strict(),
]);

/**
 * PATCH /api/settings — change one setting for the company or one branch, or reset it
 * (company → default; branch → follow the company value). Admin, audited.
 */
export async function PATCH(request: NextRequest) {
  try {
    const actor = await requirePermission("SETTINGS_MANAGE");
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApiError("INVALID_JSON", "Invalid JSON request body.", 400);
    }
    const input = bodySchema.parse(body);
    if (!isSettingKey(input.key)) throw new ApiError("NOT_FOUND", "Unknown setting.", 404);

    if ("reset" in input) await resetSetting(input.key, actor.id, input.branchId);
    else await saveSetting(input.key, input.value, actor.id, input.branchId);
    return successResponse({ key: input.key }, { message: "Setting saved." });
  } catch (error) {
    return handleApiError(error);
  }
}
