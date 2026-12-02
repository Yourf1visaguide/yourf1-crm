import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { createNoteSchema } from "@/features/client-profile/schemas";
import { createNote, listNotes } from "@/features/client-profile/server/profile-notes";
import { optionalParam, readJson, routeId } from "@/features/client-profile/server/route-helpers";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/clients/:id/notes?cursor=&focus=<noteId> — notes this person may see, newest first. */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    return successResponse(await listNotes(id, { cursor: optionalParam(request, "cursor"), focus: optionalParam(request, "focus") }));
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST /api/clients/:id/notes — add a note (@mentions notify; optional follow-up for someone). */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    const note = await createNote(id, createNoteSchema.parse(await readJson(request)));
    return successResponse(note, { message: "Note added." });
  } catch (error) {
    return handleApiError(error);
  }
}
