-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "jobOfferId" TEXT;

-- CreateIndex
CREATE INDEX "Report_jobOfferId_idx" ON "Report"("jobOfferId");

-- CreateIndex
CREATE UNIQUE INDEX "Report_jobOfferId_reporterId_key" ON "Report"("jobOfferId", "reporterId");

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_jobOfferId_fkey" FOREIGN KEY ("jobOfferId") REFERENCES "JobOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

