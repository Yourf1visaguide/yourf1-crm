import { logError } from "@/lib/log-error";
import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/audit";
import { ApiError } from "@/lib/api-error";
import { getStorage } from "@/lib/storage";
import { storageConfig } from "@/lib/storage/storage.config";
import type { Prisma } from "@/prisma/generated/prisma/client";

import { detectFileType } from "./file-signature";
import {
  describeAccept,
  fileUrl,
  formatBytes,
  getUploadPurpose,
  type UploadPurpose,
  type UploadedFile,
} from "./upload-purposes";

/** Uploads not attached to any record within this time are deleted. */
const STALE_UPLOAD_MS = 24 * 60 * 60 * 1000;

// Keep only the base name, without control/quote characters, max 200 chars.
function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>]/g, "").trim().slice(0, 200);
  return cleaned || "file";
}

export function toUploadedFile(file: {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}): UploadedFile {
  return {
    id: file.id,
    name: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    url: fileUrl(file.id),
  };
}

/** Validate (size + real type) and store one file. It stays unattached until a record saves it. */
export async function saveUpload(input: {
  purpose: UploadPurpose;
  file: File;
  uploadedById: string;
}): Promise<UploadedFile> {
  const rules = getUploadPurpose(input.purpose);

  if (input.file.size === 0) {
    throw new ApiError("BAD_REQUEST", "The file is empty.", 400);
  }

  if (input.file.size > rules.maxSizeBytes) {
    throw new ApiError(
      "PAYLOAD_TOO_LARGE",
      `The file must be ${formatBytes(rules.maxSizeBytes)} or smaller.`,
      413,
    );
  }

  const bytes = new Uint8Array(await input.file.arrayBuffer());
  const detected = detectFileType(bytes);

  if (!detected || !Object.hasOwn(rules.accept, detected.mimeType)) {
    throw new ApiError(
      "UNSUPPORTED_FILE_TYPE",
      `Only ${describeAccept(rules.accept)} files are allowed.`,
      415,
    );
  }

  // Random name: the original name is never used on disk.
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const storageKey = `${rules.folder}/${now.getUTCFullYear()}/${month}/${randomUUID()}.${detected.extension}`;

  const storage = getStorage();
  await storage.put(storageKey, bytes, detected.mimeType);

  try {
    const stored = await prisma.$transaction(async (tx) => {
      const created = await tx.storedFile.create({
        data: {
          driver: storageConfig.driver,
          storageKey,
          purpose: input.purpose,
          originalName: cleanFileName(input.file.name),
          mimeType: detected.mimeType,
          sizeBytes: bytes.byteLength,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          uploadedById: input.uploadedById,
        },
        select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
      });
      // Audit: type and size only (file names can contain personal details).
      await writeAudit(tx, {
        actorId: input.uploadedById,
        action: "FILE_UPLOADED",
        entityType: "StoredFile",
        entityId: created.id,
        metadata: { purpose: input.purpose, mimeType: created.mimeType, sizeBytes: created.sizeBytes },
      });
      return created;
    });

    return toUploadedFile(stored);
  } catch (error) {
    // No DB row: remove the bytes so nothing is orphaned.
    await storage.delete(storageKey).catch(() => {});
    throw error;
  }
}

/**
 * Mark an uploaded file as used by a record. Call inside that record's transaction.
 * Only the actor's own, still-unattached upload of the same purpose is accepted.
 */
export async function attachStoredFile(
  tx: Prisma.TransactionClient,
  input: { fileId: string; purpose: UploadPurpose; actorId: string },
): Promise<void> {
  const invalid = new ApiError(
    "BAD_REQUEST",
    "The uploaded file is invalid or has expired. Please upload it again.",
    400,
  );

  const file = await tx.storedFile.findUnique({
    where: { id: input.fileId },
    select: { purpose: true, attachedAt: true, uploadedById: true },
  });

  if (
    !file ||
    file.purpose !== input.purpose ||
    file.attachedAt !== null ||
    file.uploadedById !== input.actorId
  ) {
    throw invalid;
  }

  // Conditional update: two requests cannot attach the same file.
  const { count } = await tx.storedFile.updateMany({
    where: { id: input.fileId, attachedAt: null },
    data: { attachedAt: new Date() },
  });

  if (count !== 1) throw invalid;
}

/**
 * Delete a file row and its bytes. Call after the owning record stopped
 * referencing it (i.e. after that transaction committed).
 */
export async function deleteStoredFile(
  fileId: string,
  // actorId: who removed it (null = system clean-up / replaced by a record change).
  options: { onlyIfUnattached?: boolean; actorId?: string | null } = {},
): Promise<boolean> {
  const file = await prisma.storedFile.findUnique({
    where: { id: fileId },
    select: { driver: true, storageKey: true, purpose: true },
  });

  if (!file) return false;

  // Row first: a row never points at missing bytes. Leftover bytes are only logged.
  const count = await prisma.$transaction(async (tx) => {
    const result = await tx.storedFile.deleteMany({
      where: { id: fileId, ...(options.onlyIfUnattached ? { attachedAt: null } : {}) },
    });
    if (result.count > 0 && options.actorId) {
      await writeAudit(tx, { actorId: options.actorId, action: "FILE_DELETED", entityType: "StoredFile", entityId: fileId, metadata: { purpose: file.purpose } });
    }
    return result.count;
  });

  if (count === 0) return false;

  await getStorage(file.driver)
    .delete(file.storageKey)
    .catch((error) => logError("file.delete", error));

  return true;
}

/** Remove uploads never attached to a record (e.g. a form that was abandoned). */
export async function deleteStaleUploads(limit = 50): Promise<number> {
  const stale = await prisma.storedFile.findMany({
    where: { attachedAt: null, createdAt: { lt: new Date(Date.now() - STALE_UPLOAD_MS) } },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let deleted = 0;
  for (const { id } of stale) {
    if (await deleteStoredFile(id, { onlyIfUnattached: true })) deleted += 1;
  }
  return deleted;
}
