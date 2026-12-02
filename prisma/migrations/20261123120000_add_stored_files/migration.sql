-- Uploaded files (storage key + driver, never a URL) and branch letterhead.
BEGIN;

CREATE TABLE "StoredFile" (
    "id" TEXT NOT NULL,
    "driver" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedById" TEXT,
    "attachedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredFile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StoredFile_storageKey_key" ON "StoredFile"("storageKey");
CREATE INDEX "StoredFile_purpose_idx" ON "StoredFile"("purpose");
CREATE INDEX "StoredFile_attachedAt_createdAt_idx" ON "StoredFile"("attachedAt", "createdAt");

ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_uploadedById_fkey"
  FOREIGN KEY ("uploadedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Branch letterhead (optional, one file per branch).
ALTER TABLE "Branch" ADD COLUMN "letterheadFileId" TEXT;

CREATE UNIQUE INDEX "Branch_letterheadFileId_key" ON "Branch"("letterheadFileId");

ALTER TABLE "Branch" ADD CONSTRAINT "Branch_letterheadFileId_fkey"
  FOREIGN KEY ("letterheadFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
