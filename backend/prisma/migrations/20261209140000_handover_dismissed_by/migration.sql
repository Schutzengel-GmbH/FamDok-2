-- AlterTable
ALTER TABLE "Handover" ADD COLUMN     "dismissedByIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Handovers that happened before this warning existed must not show up as new warnings
UPDATE "Handover" SET "dismissedByIds" = "addedIds";
