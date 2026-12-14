-- CreateEnum
CREATE TYPE "AccessMode" AS ENUM ('HOTSPOT', 'PPPOE');

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "accessAccountId" TEXT;

-- AlterTable
ALTER TABLE "routers" ADD COLUMN     "hotspotLoginUrl" TEXT,
ADD COLUMN     "hotspotServer" TEXT,
ADD COLUMN     "pppLocalAddress" TEXT,
ADD COLUMN     "pppRemotePool" TEXT;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "accessAccountId" TEXT,
ADD COLUMN     "accessMinutes" INTEGER,
ADD COLUMN     "nextVerificationAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "access_accounts" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "routerId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "mode" "AccessMode" NOT NULL,
    "username" TEXT NOT NULL,
    "passwordEnc" TEXT NOT NULL,
    "portalTokenHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "suspended" BOOLEAN NOT NULL DEFAULT false,
    "enabledOnRouter" BOOLEAN NOT NULL DEFAULT false,
    "nextSyncAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" TIMESTAMP(3),
    "syncError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "access_accounts_username_key" ON "access_accounts"("username");

-- CreateIndex
CREATE UNIQUE INDEX "access_accounts_portalTokenHash_key" ON "access_accounts"("portalTokenHash");

-- CreateIndex
CREATE INDEX "access_accounts_nextSyncAt_idx" ON "access_accounts"("nextSyncAt");

-- CreateIndex
CREATE INDEX "access_accounts_customerId_idx" ON "access_accounts"("customerId");

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_accessAccountId_fkey" FOREIGN KEY ("accessAccountId") REFERENCES "access_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_accessAccountId_fkey" FOREIGN KEY ("accessAccountId") REFERENCES "access_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_accounts" ADD CONSTRAINT "access_accounts_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_accounts" ADD CONSTRAINT "access_accounts_routerId_fkey" FOREIGN KEY ("routerId") REFERENCES "routers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_accounts" ADD CONSTRAINT "access_accounts_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
