-- AlterTable
ALTER TABLE "TeachingEnrollment" ADD COLUMN     "targetScore" DECIMAL(4,1);

-- CreateTable
CREATE TABLE "TeachingMockTest" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "testDate" DATE NOT NULL,
    "courseType" "LanguageCourseType" NOT NULL,
    "listening" DECIMAL(4,1) NOT NULL,
    "reading" DECIMAL(4,1) NOT NULL,
    "writing" DECIMAL(4,1) NOT NULL,
    "speaking" DECIMAL(4,1) NOT NULL,
    "overall" DECIMAL(4,1) NOT NULL,
    "note" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeachingMockTest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeachingMockTest_enrollmentId_testDate_idx" ON "TeachingMockTest"("enrollmentId", "testDate");

-- AddForeignKey
ALTER TABLE "TeachingMockTest" ADD CONSTRAINT "TeachingMockTest_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "TeachingEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeachingMockTest" ADD CONSTRAINT "TeachingMockTest_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
