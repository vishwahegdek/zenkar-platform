-- Additive only: who set each attendance row. Existing rows are manual. [BIO-02]
-- AlterTable
ALTER TABLE "attendance" ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'manual';

