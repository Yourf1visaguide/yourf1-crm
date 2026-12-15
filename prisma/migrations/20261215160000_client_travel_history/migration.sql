-- CreateEnum
CREATE TYPE "ClientVisaPurpose" AS ENUM ('STUDY', 'TOURIST', 'WORK', 'BUSINESS', 'FAMILY_VISIT', 'TRANSIT', 'OTHER');

-- CreateTable
CREATE TABLE "ClientTravelHistory" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "country" "Country" NOT NULL,
    "otherCountry" TEXT,
    "purpose" "ClientVisaPurpose" NOT NULL,
    "visaType" TEXT,
    "fromDate" DATE NOT NULL,
    "toDate" DATE,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientTravelHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientVisaRefusal" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "country" "Country" NOT NULL,
    "otherCountry" TEXT,
    "purpose" "ClientVisaPurpose" NOT NULL,
    "refusalYear" INTEGER NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientVisaRefusal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClientTravelHistory_clientId_idx" ON "ClientTravelHistory"("clientId");

-- CreateIndex
CREATE INDEX "ClientVisaRefusal_clientId_idx" ON "ClientVisaRefusal"("clientId");

-- AddForeignKey
ALTER TABLE "ClientTravelHistory" ADD CONSTRAINT "ClientTravelHistory_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientVisaRefusal" ADD CONSTRAINT "ClientVisaRefusal_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
