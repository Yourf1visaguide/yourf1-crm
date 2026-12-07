import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { readJson, routeId } from "@/features/client-profile/server/route-helpers";
import { reviewDocumentSchema } from "@/features/documents/schemas";
import { reviewDocument } from "@/features/documents/server/application-documents";

type RouteContext = { params: Promise<{ id: string; documentId: string }> };

/** POST /api/clients/:id/documents/:documentId/review — Filing: verify / reject / missing / not required / reopen. */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { id, documentId } = await params;
    const input = reviewDocumentSchema.parse(await readJson(request));
    const result = await reviewDocument(routeId(id), routeId(documentId, "Document"), input);
    return successResponse(result, { message: `Marked as ${result.label.toLowerCase()}.` });
  } catch (error) {
    return handleApiError(error);
  }
}
