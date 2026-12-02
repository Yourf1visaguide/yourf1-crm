-- Branch management foundation.
-- Runs in one transaction: any failure leaves the database unchanged.
BEGIN;

-- Branch: invoice details and deactivation audit.
ALTER TABLE "Branch"
  ADD COLUMN "gstin" TEXT,
  ADD COLUMN "invoicePrefix" TEXT,
  ADD COLUMN "deactivatedAt" TIMESTAMP(3),
  ADD COLUMN "deactivatedById" TEXT,
  ADD COLUMN "deactivationReason" TEXT;

CREATE UNIQUE INDEX "Branch_invoicePrefix_key" ON "Branch"("invoicePrefix");

ALTER TABLE "Branch" ADD CONSTRAINT "Branch_deactivatedById_fkey"
  FOREIGN KEY ("deactivatedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- EmployeeCompensation.branchId: backfill from the employee's primary branch.
ALTER TABLE "EmployeeCompensation" ADD COLUMN "branchId" TEXT;

UPDATE "EmployeeCompensation" AS c
SET "branchId" = u."branchId"
FROM "Employee" AS e
JOIN "user" AS u ON u."id" = e."userId"
WHERE e."id" = c."employeeId";

-- Fallback for employees without a primary branch: the oldest branch.
UPDATE "EmployeeCompensation"
SET "branchId" = (SELECT "id" FROM "Branch" ORDER BY "createdAt" ASC LIMIT 1)
WHERE "branchId" IS NULL;

ALTER TABLE "EmployeeCompensation" ALTER COLUMN "branchId" SET NOT NULL;

CREATE INDEX "EmployeeCompensation_branchId_idx" ON "EmployeeCompensation"("branchId");

ALTER TABLE "EmployeeCompensation" ADD CONSTRAINT "EmployeeCompensation_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- OfficeDailyReport.branchId: backfill from the creator's primary branch.
ALTER TABLE "OfficeDailyReport" ADD COLUMN "branchId" TEXT;

UPDATE "OfficeDailyReport" AS r
SET "branchId" = u."branchId"
FROM "user" AS u
WHERE u."id" = r."createdById";

UPDATE "OfficeDailyReport"
SET "branchId" = (SELECT "id" FROM "Branch" ORDER BY "createdAt" ASC LIMIT 1)
WHERE "branchId" IS NULL;

ALTER TABLE "OfficeDailyReport" ALTER COLUMN "branchId" SET NOT NULL;

-- One report per branch per day (was one per day across all branches).
DROP INDEX "OfficeDailyReport_reportDate_key";

CREATE UNIQUE INDEX "OfficeDailyReport_branchId_reportDate_key" ON "OfficeDailyReport"("branchId", "reportDate");

ALTER TABLE "OfficeDailyReport" ADD CONSTRAINT "OfficeDailyReport_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
