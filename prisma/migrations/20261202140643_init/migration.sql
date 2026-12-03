-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icpText" TEXT NOT NULL,
    "companyPrompt" TEXT,
    "titlePrompt" TEXT,
    "status" TEXT NOT NULL DEFAULT 'created',
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "blankEmailCount" INTEGER NOT NULL DEFAULT 0,
    "invalidEmailCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateEmailCount" INTEGER NOT NULL DEFAULT 0,
    "remainingLeads" INTEGER NOT NULL DEFAULT 0,
    "companyFitCount" INTEGER NOT NULL DEFAULT 0,
    "companyNoFitCount" INTEGER NOT NULL DEFAULT 0,
    "titleFitCount" INTEGER NOT NULL DEFAULT 0,
    "titleNoFitCount" INTEGER NOT NULL DEFAULT 0,
    "personalEmailDropCount" INTEGER NOT NULL DEFAULT 0,
    "domainMismatchDropCount" INTEGER NOT NULL DEFAULT 0,
    "finalQualifiedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "fullName" TEXT,
    "jobTitle" TEXT,
    "email" TEXT NOT NULL,
    "companyName" TEXT,
    "companyDomain" TEXT,
    "employeeCount" INTEGER,
    "companySize" TEXT,
    "industry" TEXT,
    "companyDescription" TEXT,
    "companyWebsite" TEXT,
    "country" TEXT,
    "state" TEXT,
    "city" TEXT,
    "rawData" JSONB NOT NULL,
    "preprocessingStatus" TEXT NOT NULL DEFAULT 'valid',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualificationResult" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "companyFitStatus" TEXT,
    "companyFitReason" TEXT,
    "titleFitStatus" TEXT,
    "titleFitReason" TEXT,
    "personalEmailCheck" BOOLEAN,
    "domainMatchCheck" BOOLEAN,
    "nameCheck" BOOLEAN,
    "companyNameCheck" BOOLEAN,
    "postFitDetails" JSONB,
    "aiResponse" JSONB,
    "finalQualified" BOOLEAN NOT NULL DEFAULT false,
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QualificationResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Campaign_createdAt_idx" ON "Campaign"("createdAt");

-- CreateIndex
CREATE INDEX "Lead_campaignId_idx" ON "Lead"("campaignId");

-- CreateIndex
CREATE INDEX "Lead_email_idx" ON "Lead"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_campaignId_email_key" ON "Lead"("campaignId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "QualificationResult_leadId_key" ON "QualificationResult"("leadId");

-- CreateIndex
CREATE INDEX "QualificationResult_finalQualified_idx" ON "QualificationResult"("finalQualified");

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualificationResult" ADD CONSTRAINT "QualificationResult_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
