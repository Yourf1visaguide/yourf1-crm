import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { updateCredentialSchema } from "@/features/client-profile/credential-schemas";
import { deleteCredential, updateCredential } from "@/features/client-profile/server/profile-credentials";
import { readJson, routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string; credentialId: string }> };

/** PATCH /api/clients/:id/credentials/:credentialId — edit (blank password keeps the old one). */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id, credentialId } = await params;
    const result = await updateCredential(routeId(id), routeId(credentialId, "Credential"), updateCredentialSchema.parse(await readJson(request)));
    return successResponse(result, { message: "Credential updated." });
  } catch (error) {
    return handleApiError(error);
  }
}

/** DELETE /api/clients/:id/credentials/:credentialId — remove an account (audited). */
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    requireBrowserOrigin(_request);
    const { id, credentialId } = await params;
    return successResponse(await deleteCredential(routeId(id), routeId(credentialId, "Credential")), { message: "Credential deleted." });
  } catch (error) {
    return handleApiError(error);
  }
}
