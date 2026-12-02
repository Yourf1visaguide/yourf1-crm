import { after, type NextRequest } from "next/server";

import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth/require-permission";
import { getUploadPurpose, isUploadPurpose } from "@/lib/uploads/upload-purposes";
import { deleteStaleUploads, saveUpload } from "@/lib/uploads/upload-service";

// Room for multipart boundaries and the other form fields.
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

/**
 * POST /api/uploads?purpose=BRANCH_LETTERHEAD   (multipart form, field "file")
 * Permission and size limit are checked before the body is read.
 */
export async function POST(request: NextRequest) {
  try {
    const purpose = request.nextUrl.searchParams.get("purpose");

    if (!isUploadPurpose(purpose)) {
      throw new ApiError("BAD_REQUEST", "Unknown upload purpose.", 400);
    }

    const rules = getUploadPurpose(purpose);
    const actor = await requirePermission(rules.uploadPermission);

    const declaredLength = Number(request.headers.get("content-length") ?? 0);
    if (declaredLength > rules.maxSizeBytes + MULTIPART_OVERHEAD_BYTES) {
      throw new ApiError("PAYLOAD_TOO_LARGE", "The file is too large.", 413);
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ApiError("BAD_REQUEST", "Invalid upload request.", 400);
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new ApiError("BAD_REQUEST", "No file was provided.", 400);
    }

    const uploaded = await saveUpload({ purpose, file, uploadedById: actor.id });

    // Housekeeping after the response: remove abandoned uploads older than 24h.
    after(() =>
      deleteStaleUploads().catch((error) =>
        console.error("Stale upload cleanup failed", error),
      ),
    );

    return successResponse(uploaded, {
      status: 201,
      message: "File uploaded successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
