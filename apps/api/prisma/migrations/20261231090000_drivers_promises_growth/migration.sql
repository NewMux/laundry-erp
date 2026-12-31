-- Drivers, on-time promise, reported problems, Ghassla fees, promo and referral codes, repeat orders, staff phone alerts.
-- AlterEnum
ALTER TYPE "HandoverStatus" ADD VALUE 'PICKED_UP';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WalletTxnType" ADD VALUE 'LATE_CREDIT';
ALTER TYPE "WalletTxnType" ADD VALUE 'REFERRAL';
ALTER TYPE "WalletTxnType" ADD VALUE 'GOODWILL';

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "fromMarket" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "referralCode" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "commission" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN     "driverId" TEXT,
ADD COLUMN     "driverName" TEXT,
ADD COLUMN     "driverTries" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "handedTo" TEXT,
ADD COLUMN     "handedVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "late" BOOLEAN,
ADD COLUMN     "lateCredit" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN     "promisedAt" TIMESTAMP(3),
ADD COLUMN     "promoCode" TEXT,
ADD COLUMN     "promoCodeId" TEXT,
ADD COLUMN     "referrerId" TEXT,
ADD COLUMN     "repeatOrderId" TEXT;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "commissionOn" TEXT NOT NULL DEFAULT 'MARKET',
ADD COLUMN     "commissionPercent" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PromoCode" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "DiscountType" NOT NULL,
    "value" DECIMAL(12,3) NOT NULL,
    "maxDiscount" DECIMAL(12,3),
    "minOrder" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "firstOrderOnly" BOOLEAN NOT NULL DEFAULT false,
    "maxUses" INTEGER,
    "endsOn" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromoCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderIssue" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "reply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "repliedBy" TEXT,
    "credit" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "resolvedAt" TIMESTAMP(3),
    "escalatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepeatOrder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "everyDays" INTEGER NOT NULL,
    "nextOn" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "problem" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepeatOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeePayment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "amount" DECIMAL(12,3) NOT NULL,
    "byName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffPushToken" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "lang" TEXT NOT NULL DEFAULT 'en',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffPushToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PromoCode_tenantId_code_key" ON "PromoCode"("tenantId", "code");

-- CreateIndex
CREATE INDEX "OrderIssue_tenantId_resolvedAt_idx" ON "OrderIssue"("tenantId", "resolvedAt");

-- CreateIndex
CREATE INDEX "OrderIssue_orderId_idx" ON "OrderIssue"("orderId");

-- CreateIndex
CREATE INDEX "RepeatOrder_nextOn_idx" ON "RepeatOrder"("nextOn");

-- CreateIndex
CREATE INDEX "RepeatOrder_tenantId_customerId_idx" ON "RepeatOrder"("tenantId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "FeePayment_tenantId_month_key" ON "FeePayment"("tenantId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "StaffPushToken_token_key" ON "StaffPushToken"("token");

-- CreateIndex
CREATE INDEX "StaffPushToken_tenantId_idx" ON "StaffPushToken"("tenantId");

-- CreateIndex
CREATE INDEX "StaffPushToken_userId_idx" ON "StaffPushToken"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_tenantId_referralCode_key" ON "Customer"("tenantId", "referralCode");

-- CreateIndex
CREATE INDEX "Order_promoCodeId_idx" ON "Order"("promoCodeId");

-- AddForeignKey
ALTER TABLE "PromoCode" ADD CONSTRAINT "PromoCode_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIssue" ADD CONSTRAINT "OrderIssue_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIssue" ADD CONSTRAINT "OrderIssue_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderIssue" ADD CONSTRAINT "OrderIssue_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepeatOrder" ADD CONSTRAINT "RepeatOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepeatOrder" ADD CONSTRAINT "RepeatOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffPushToken" ADD CONSTRAINT "StaffPushToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Closed to the Supabase Data API, like every other table (see 20261007060000_enable_row_level_security).
ALTER TABLE "PromoCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OrderIssue" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RepeatOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FeePayment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StaffPushToken" ENABLE ROW LEVEL SECURITY;

-- Shops opened before drivers existed get the role too (new shops get it from the app).
INSERT INTO "Role" ("id", "tenantId", "key", "name", "permissions", "isSystem", "updatedAt")
SELECT gen_random_uuid()::text, t."id", 'DRIVER', 'Driver',
  '{"modules":{"driving":["view","edit"]},"caps":{"viewPrices":true,"viewCustomerPhone":true,"cancelPaidOrders":false,"overridePrice":false,"editSalary":false},"maxDiscountPercent":0}'::jsonb, true, CURRENT_TIMESTAMP
FROM "Tenant" t
ON CONFLICT ("tenantId", "key") DO NOTHING;
