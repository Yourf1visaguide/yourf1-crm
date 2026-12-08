import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import { NextRequest } from "next/server";

import { handleApiError } from "@/lib/api-response";
import { revealCredential } from "@/features/client-profile/server/profile-credentials";
import { routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string; credentialId: string }> };

/**
 * POST /api/clients/:id/credentials/:credentialId/reveal — the decrypted username, password and
 * notes, for the person who pressed "Reveal" (audited). Never cached.
 */
export async function POST(_request: NextRequest, { params }: RouteContext) {
  try {
    requireBrowserOrigin(_request);
    const { id, credentialId } = await params;
    const revealed = await revealCredential(routeId(id), routeId(credentialId, "Credential"));
    return Response.json({ success: true, data: revealed }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
