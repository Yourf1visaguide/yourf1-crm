/*
  Warnings:

  - The values [STUDENT_EMAIL_PASSWORD,VFS_PASSWORD,VISA_FORM_PASSWORD,CGI_USERNAME,CGI_PASSWORD,DS160_USERNAME,DS160_PASSWORD,EMAIL_2,EMAIL_3] on the enum `ApplicationCredentialType` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `checksum` on the `ApplicationDocument` table. All the data in the column will be lost.
  - You are about to drop the column `fileName` on the `ApplicationDocument` table. All the data in the column will be lost.
  - You are about to drop the column `mimeType` on the `ApplicationDocument` table. All the data in the column will be lost.
  - You are about to drop the column `reminderEveryDays` on the `ApplicationDocument` table. All the data in the column will be lost.
  - You are about to drop the column `sizeBytes` on the `ApplicationDocument` table. All the data in the column will be lost.
  - You are about to drop the column `storageKey` on the `ApplicationDocument` table. All the data in the column will be lost.
  - You are about to drop the column `uploadedAt` on the `ApplicationDocument` table. All the data in the column will be lost.
  - You are about to drop the column `uploadedById` on the `ApplicationDocument` table. All the data in the column will be lost.
  - You are about to drop the column `country` on the `DocumentRequirement` table. All the data in the column will be lost.
  - You are about to drop the column `reminderEveryDays` on the `DocumentRequirement` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[applicationId,documentKey]` on the table `ApplicationDocument` will be added. If there are existing duplicate values, this will fail.
  - Made the column `applicationType` on table `DocumentRequirement` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "ApplicationCredentialType_new" AS ENUM ('STUDENT_EMAIL', 'UNIVERSITY_PORTAL', 'VFS', 'VISA_FORM', 'CGI', 'DS160', 'OTHER');
ALTER TABLE "public"."ApplicationCredential" ALTER COLUMN "type" DROP DEFAULT;
ALTER TABLE "ApplicationCredential" ALTER COLUMN "type" TYPE "ApplicationCredentialType_new" USING ("type"::text::"ApplicationCredentialType_new");
ALTER TYPE "ApplicationCredentialType" RENAME TO "ApplicationCredentialType_old";
ALTER TYPE "ApplicationCredentialType_new" RENAME TO "ApplicationCredentialType";
DROP TYPE "public"."ApplicationCredentialType_old";
ALTER TABLE "ApplicationCredential" ALTER COLUMN "type" SET DEFAULT 'OTHER';
COMMIT;

-- DropForeignKey
ALTER TABLE "ApplicationDocument" DROP CONSTRAINT "ApplicationDocument_uploadedById_fkey";

-- AlterTable
ALTER TABLE "ApplicationDocument" DROP COLUMN "checksum",
DROP COLUMN "fileName",
DROP COLUMN "mimeType",
DROP COLUMN "reminderEveryDays",
DROP COLUMN "sizeBytes",
DROP COLUMN "storageKey",
DROP COLUMN "uploadedAt",
DROP COLUMN "uploadedById",
ADD COLUMN     "statusNote" TEXT,
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedById" TEXT;

-- AlterTable
ALTER TABLE "DocumentRequirement" DROP COLUMN "country",
DROP COLUMN "reminderEveryDays",
ADD COLUMN     "alertWhenMissing" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "applicationType" SET NOT NULL;

-- CreateTable
CREATE TABLE "ApplicationDocumentVersion" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "versionNo" INTEGER NOT NULL,
    "fileId" TEXT NOT NULL,
    "uploadedById" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rejectedAt" TIMESTAMP(3),
    "rejectedById" TEXT,
    "rejectionReason" TEXT,

    CONSTRAINT "ApplicationDocumentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationDocumentVersion_fileId_key" ON "ApplicationDocumentVersion"("fileId");

-- CreateIndex
CREATE INDEX "ApplicationDocumentVersion_documentId_idx" ON "ApplicationDocumentVersion"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationDocumentVersion_documentId_versionNo_key" ON "ApplicationDocumentVersion"("documentId", "versionNo");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationDocument_applicationId_documentKey_key" ON "ApplicationDocument"("applicationId", "documentKey");

-- CreateIndex
CREATE INDEX "DocumentRequirement_applicationType_isActive_sortOrder_idx" ON "DocumentRequirement"("applicationType", "isActive", "sortOrder");

-- AddForeignKey
ALTER TABLE "ApplicationDocument" ADD CONSTRAINT "ApplicationDocument_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationDocumentVersion" ADD CONSTRAINT "ApplicationDocumentVersion_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "ApplicationDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationDocumentVersion" ADD CONSTRAINT "ApplicationDocumentVersion_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationDocumentVersion" ADD CONSTRAINT "ApplicationDocumentVersion_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationDocumentVersion" ADD CONSTRAINT "ApplicationDocumentVersion_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
