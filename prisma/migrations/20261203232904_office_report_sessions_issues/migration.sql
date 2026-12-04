/*
  Warnings:

  - A unique constraint covering the columns `[branchId,reportDate,session]` on the table `OfficeDailyReport` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "OfficeReportSession" AS ENUM ('MORNING', 'EVENING');

-- CreateEnum
CREATE TYPE "OfficeIssueStatus" AS ENUM ('OPEN', 'RESOLVED');

-- DropIndex
DROP INDEX "OfficeDailyReport_branchId_reportDate_key";

-- AlterTable
ALTER TABLE "OfficeDailyReport" ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "editedById" TEXT,
ADD COLUMN     "session" "OfficeReportSession" NOT NULL DEFAULT 'MORNING';

-- CreateTable
CREATE TABLE "OfficeIssue" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "actionTaken" TEXT,
    "followUpRequired" BOOLEAN NOT NULL DEFAULT false,
    "status" "OfficeIssueStatus" NOT NULL DEFAULT 'OPEN',
    "openedReportId" TEXT NOT NULL,
    "lastReportId" TEXT NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "resolvedNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfficeIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OfficeIssue_branchId_status_idx" ON "OfficeIssue"("branchId", "status");

-- CreateIndex
CREATE INDEX "OfficeIssue_branchId_itemKey_status_idx" ON "OfficeIssue"("branchId", "itemKey", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OfficeDailyReport_branchId_reportDate_session_key" ON "OfficeDailyReport"("branchId", "reportDate", "session");

-- AddForeignKey
ALTER TABLE "OfficeDailyReport" ADD CONSTRAINT "OfficeDailyReport_editedById_fkey" FOREIGN KEY ("editedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficeIssue" ADD CONSTRAINT "OfficeIssue_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficeIssue" ADD CONSTRAINT "OfficeIssue_openedReportId_fkey" FOREIGN KEY ("openedReportId") REFERENCES "OfficeDailyReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficeIssue" ADD CONSTRAINT "OfficeIssue_lastReportId_fkey" FOREIGN KEY ("lastReportId") REFERENCES "OfficeDailyReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfficeIssue" ADD CONSTRAINT "OfficeIssue_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
