import { requireBrowserOrigin } from "@/lib/http/browser-origin";
import type { NextRequest } from "next/server";

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { handleApiError, successResponse } from "@/lib/api-response";
import { getCurrentUser } from "@/lib/auth/get-current-user-server-side";
import { hasPermission } from "@/lib/auth/branch-access";
import { getStorage } from "@/lib/storage";
import { getUploadPurpose, isUploadPurpose } from "@/lib/uploads/upload-purposes";
import { deleteStoredFile } from "@/lib/uploads/upload-service";

type RouteContext = { params: Promise<{ id: string }> };

async function requireViewer() {
  const user = await getCurrentUser();
  if (!user) throw new ApiError("UNAUTHENTICATED", "Authentication is required.", 401);
  if (user.branchLocked) {
    throw new ApiError("BRANCH_INACTIVE", "Your branch has been deactivated.", 403);
  }
  return user;
}

/** GET /api/files/:id  - signed-in users only; never a public URL. */
export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const user = await requireViewer();
    const { id } = await params;

    const file = await prisma.storedFile.findUnique({
      where: { id },
      select: {
        driver: true,
        storageKey: true,
        purpose: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        sha256: true,
        uploadedById: true,
        attachedAt: true,
      },
    });

    // Every "not allowed" case looks like "not found".
    const notFound = new ApiError("NOT_FOUND", "File not found.", 404);
    if (!file || !isUploadPurpose(file.purpose)) throw notFound;

    const { viewPermission, previewOnly } = getUploadPurpose(file.purpose);
    if (viewPermission && !hasPermission(user.roles, viewPermission)) throw notFound;

    // Saved preview-only files are served by their feature's route (with its own access checks).
    if (previewOnly && file.attachedAt) throw notFound;

    // An unsaved upload is only visible to the person who uploaded it (preview).
    if (!file.attachedAt && file.uploadedById !== user.id) throw notFound;

    const etag = `"${file.sha256}"`;
    const headers = {
      "Content-Type": file.mimeType,
      // Re-check access on every view; ETag makes repeat views cheap (304).
      "Cache-Control": "private, no-cache",
      ETag: etag,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    };

    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers });
    }

    const stream = await getStorage(file.driver).get(file.storageKey);
    if (!stream) throw notFound;

    return new Response(stream, {
      headers: { ...headers, "Content-Length": String(file.sizeBytes) },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/** DELETE /api/files/:id - only your own upload that no record uses yet. */
export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    requireBrowserOrigin(_request);
    const user = await requireViewer();
    const { id } = await params;

    const file = await prisma.storedFile.findUnique({
      where: { id },
      select: { uploadedById: true, attachedAt: true },
    });

    if (!file || file.uploadedById !== user.id || file.attachedAt !== null) {
      throw new ApiError("NOT_FOUND", "File not found.", 404);
    }

    await deleteStoredFile(id, { onlyIfUnattached: true, actorId: user.id });

    return successResponse({ id }, { message: "File removed." });
  } catch (error) {
    return handleApiError(error);
  }
}
