-- Additive only: nullable column + unique index. Existing expenses keep NULL. [EXP-04]
-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "idempotency_key" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "expenses_idempotency_key_key" ON "expenses"("idempotency_key");
