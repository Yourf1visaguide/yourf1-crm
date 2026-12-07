import { NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { optionalParam, readJson, routeId } from "@/features/client-profile/server/route-helpers";
import { addDocumentSchema } from "@/features/documents/schemas";
import { addDocuments, listDocuments } from "@/features/documents/server/application-documents";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/clients/:id/documents?lead= — the converted lead's document checklist. Reception, Filing, Admin. */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    const leadId = optionalParam(request, "lead");
    if (!leadId) throw new ApiError("BAD_REQUEST", "Choose a lead.", 400);
    return successResponse(await listDocuments(id, leadId));
  } catch (error) {
    return handleApiError(error);
  }
}

/** POST /api/clients/:id/documents — add items from the list, or an "Other" document (with reason). */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const id = routeId((await params).id);
    const result = await addDocuments(id, addDocumentSchema.parse(await readJson(request)));
    return successResponse(result, { message: result.added ? "Document added." : "Nothing new to add." });
  } catch (error) {
    return handleApiError(error);
  }
}
