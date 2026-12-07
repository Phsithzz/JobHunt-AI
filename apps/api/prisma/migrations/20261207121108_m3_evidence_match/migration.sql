-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "match" JSONB,
ADD COLUMN     "matchError" TEXT,
ADD COLUMN     "matchQueuedAt" TIMESTAMP(3),
ADD COLUMN     "matchStatus" "ExtractionStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "matchedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "factsChangedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "EvidenceFact" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "project" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "source" TEXT,
    "tags" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvidenceFact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EvidenceFact_userId_project_idx" ON "EvidenceFact"("userId", "project");

-- CreateIndex
CREATE INDEX "Job_matchStatus_matchQueuedAt_idx" ON "Job"("matchStatus", "matchQueuedAt");

-- AddForeignKey
ALTER TABLE "EvidenceFact" ADD CONSTRAINT "EvidenceFact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
