import { readJson } from "@/lib/http/read-body";
import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { rateLimit } from "@/features/integrations/core/rate-limit";
import { requireConversationAccess } from "@/features/conversations/server/conversation-access";
import { addNote, listNotes } from "@/features/conversations/server/conversation-internal";
import { addNoteSchema } from "@/features/conversations/schemas/conversation-schemas";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/conversations/:id/notes — internal notes (staff only, never sent to WhatsApp). */
export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    await requireConversationAccess(id, "read");
    return successResponse(await listNotes(id));
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST /api/conversations/:id/notes — add an internal note. */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const access = await requireConversationAccess(id, "note");
    if (!rateLimit(`inbox-note:${access.actor.id}`, 30, 60_000)) {
      throw new ApiError("RATE_LIMITED", "Too many notes in a minute. Please wait a moment.", 429);
    }
    const { body } = addNoteSchema.parse(await readJson(request));
    return successResponse(await addNote(access, body), { message: "Note added.", status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
