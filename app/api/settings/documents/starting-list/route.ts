import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { readJson } from "@/features/client-profile/server/route-helpers";
import { loadStartingListSchema } from "@/features/documents/schemas";
import { loadStartingList } from "@/features/documents/server/requirement-service";

/** POST /api/settings/documents/starting-list — add the suggested documents not in the list yet (Admin). */
export async function POST(request: NextRequest) {
  try {
    const { applicationType } = loadStartingListSchema.parse(await readJson(request));
    const result = await loadStartingList(applicationType);
    return successResponse(result, { message: result.added ? `${result.added} document(s) added.` : "The list already has all suggested documents." });
  } catch (error) {
    return handleApiError(error);
  }
}
