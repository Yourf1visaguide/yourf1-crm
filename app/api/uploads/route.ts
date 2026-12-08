import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import { logError } from "@/lib/log-error";
import { readBytes } from "@/lib/http/read-body";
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
    requireBrowserOrigin(request);
    const purpose = request.nextUrl.searchParams.get("purpose");

    if (!isUploadPurpose(purpose)) {
      throw new ApiError("BAD_REQUEST", "Unknown upload purpose.", 400);
    }

    const rules = getUploadPurpose(purpose);
    const actor = await requirePermission(rules.uploadPermission);

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.split(";")[0].trim().toLowerCase() !== "multipart/form-data") {
      throw new ApiError("BAD_REQUEST", "Send the file as multipart form data.", 415);
    }
    const bytes = await readBytes(request, rules.maxSizeBytes + MULTIPART_OVERHEAD_BYTES);
    let formData: FormData;
    try {
      formData = await new Response(new Uint8Array(bytes), { headers: { "Content-Type": contentType } }).formData();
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
        logError("upload.cleanup", error),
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
