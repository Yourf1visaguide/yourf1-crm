import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { readJson, routeId } from "@/features/client-profile/server/route-helpers";
import { uploadDocumentSchema } from "@/features/documents/schemas";
import { uploadDocumentVersion } from "@/features/documents/server/application-documents";

type RouteContext = { params: Promise<{ id: string; documentId: string }> };

/** POST /api/clients/:id/documents/:documentId/versions — save an uploaded file as the item's new version. */
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { id, documentId } = await params;
    const { fileId } = uploadDocumentSchema.parse(await readJson(request));
    const result = await uploadDocumentVersion(routeId(id), routeId(documentId, "Document"), fileId);
    return successResponse(result, { message: "Document uploaded." });
  } catch (error) {
    return handleApiError(error);
  }
}
