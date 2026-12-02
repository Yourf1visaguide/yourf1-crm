import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { mentionablePeople } from "@/features/client-profile/server/profile-notes";
import { routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/clients/:id/mentions?q=as — colleagues to suggest after "@" (only people who can open this profile). */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    const query = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 30).replace(/[^a-zA-Z0-9_.@]/g, "");
    const people = await mentionablePeople(id, query);
    return successResponse(people.map((user) => ({ id: user.id, name: user.name, username: user.username, roles: user.roles })));
  } catch (error) {
    return handleApiError(error);
  }
}
