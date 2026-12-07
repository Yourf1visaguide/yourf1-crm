/*
  Warnings:

  - A unique constraint covering the columns `[proofFileId]` on the table `LeadCallAttempt` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "LeadCallAttempt" ADD COLUMN     "proofFileId" TEXT,
ADD COLUMN     "proofReused" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taskId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "LeadCallAttempt_proofFileId_key" ON "LeadCallAttempt"("proofFileId");

-- CreateIndex
CREATE INDEX "LeadCallAttempt_taskId_idx" ON "LeadCallAttempt"("taskId");

-- CreateIndex
CREATE INDEX "StoredFile_purpose_sha256_idx" ON "StoredFile"("purpose", "sha256");

-- AddForeignKey
ALTER TABLE "LeadCallAttempt" ADD CONSTRAINT "LeadCallAttempt_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadCallAttempt" ADD CONSTRAINT "LeadCallAttempt_proofFileId_fkey" FOREIGN KEY ("proofFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
