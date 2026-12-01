-- CreateEnum
CREATE TYPE "ExtractionStatus" AS ENUM ('NONE', 'QUEUED', 'RUNNING', 'DONE', 'FAILED');

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "extractedAt" TIMESTAMP(3),
ADD COLUMN     "extractedTextHash" TEXT,
ADD COLUMN     "extraction" JSONB,
ADD COLUMN     "extractionError" TEXT,
ADD COLUMN     "extractionQueuedAt" TIMESTAMP(3),
ADD COLUMN     "extractionStatus" "ExtractionStatus" NOT NULL DEFAULT 'NONE',
ALTER COLUMN "title" DROP NOT NULL,
ALTER COLUMN "company" DROP NOT NULL;

-- CreateTable
CREATE TABLE "LlmCall" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobId" TEXT,
    "purpose" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "promptTokens" INTEGER,
    "outputTokens" INTEGER,
    "durationMs" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LlmCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LlmCall_userId_createdAt_idx" ON "LlmCall"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Job_extractionStatus_extractionQueuedAt_idx" ON "Job"("extractionStatus", "extractionQueuedAt");

-- AddForeignKey
ALTER TABLE "LlmCall" ADD CONSTRAINT "LlmCall_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LlmCall" ADD CONSTRAINT "LlmCall_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;
