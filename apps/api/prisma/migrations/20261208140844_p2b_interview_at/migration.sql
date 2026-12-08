-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "interviewAt" TIMESTAMP(3),
ADD COLUMN     "remindedDayAt" TIMESTAMP(3),
ADD COLUMN     "remindedHourAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Job_interviewAt_idx" ON "Job"("interviewAt");
