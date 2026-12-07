import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { createCredentialSchema } from "@/features/client-profile/credential-schemas";
import { createCredential, listCredentials } from "@/features/client-profile/server/profile-credentials";
import { optionalParam, readJson, routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/clients/:id/credentials?lead= — the lead's application accounts (no secrets). Filing + Admin. */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    const leadId = optionalParam(request, "lead");
    if (!leadId) throw new ApiError("BAD_REQUEST", "Choose a lead.", 400);
    return successResponse(await listCredentials(id, leadId));
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST /api/clients/:id/credentials — add an account (encrypted, audited). Filing + Admin. */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    const created = await createCredential(id, createCredentialSchema.parse(await readJson(request)));
    return successResponse(created, { message: "Credential saved." });
  } catch (error) {
    return handleApiError(error);
  }
}
