import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { updateNoteSchema } from "@/features/client-profile/schemas";
import { updateNote } from "@/features/client-profile/server/profile-notes";
import { readJson, routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string; noteId: string }> };

/** PATCH /api/clients/:id/notes/:noteId — mark a follow-up done / not done, or remove (hide) a note. */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { id, noteId } = await params;
    const input = updateNoteSchema.parse(await readJson(request));
    return successResponse(await updateNote(routeId(id), routeId(noteId, "Note"), input.type), { message: "Updated." });
  } catch (error) {
    return handleApiError(error);
  }
}
