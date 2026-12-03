-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "companiesScoredCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "currentStage" TEXT NOT NULL DEFAULT 'clean',
ADD COLUMN     "lastError" TEXT,
ADD COLUMN     "parseErrorCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "parseErrors" JSONB,
ADD COLUMN     "postFitCheckedCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "titlesScoredCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "cleanedCompanyName" TEXT,
ADD COLUMN     "cleanedFirstName" TEXT,
ADD COLUMN     "cleanedFullName" TEXT,
ADD COLUMN     "cleanedLastName" TEXT,
ADD COLUMN     "companyIndustryTags" TEXT,
ADD COLUMN     "companyProducts" TEXT,
ADD COLUMN     "department" TEXT,
ADD COLUMN     "seniority" TEXT;

-- CreateIndex
CREATE INDEX "QualificationResult_companyFitStatus_idx" ON "QualificationResult"("companyFitStatus");

-- CreateIndex
CREATE INDEX "QualificationResult_titleFitStatus_idx" ON "QualificationResult"("titleFitStatus");
