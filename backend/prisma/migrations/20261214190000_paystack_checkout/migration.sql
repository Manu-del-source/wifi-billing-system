-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'PAYSTACK';

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "paystackAuthorizationUrl" TEXT,
ADD COLUMN     "paystackChannel" TEXT,
ADD COLUMN     "paystackMode" TEXT,
ADD COLUMN     "paystackReference" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "payments_paystackReference_key" ON "payments"("paystackReference");

-- CreateIndex
CREATE INDEX "payments_method_status_nextVerificationAt_idx" ON "payments"("method", "status", "nextVerificationAt");
