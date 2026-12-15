-- AlterTable
ALTER TABLE "routers" ADD COLUMN     "pppRenewalEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "accessPackageId" TEXT;

-- AlterTable
ALTER TABLE "access_accounts" ADD COLUMN     "renewalOnlyOnRouter" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "access_accounts_routerId_mode_idx" ON "access_accounts"("routerId", "mode");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_accessPackageId_fkey" FOREIGN KEY ("accessPackageId") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
