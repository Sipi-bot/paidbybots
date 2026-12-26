-- Revshare partner config, referral hits, wallet attribution, exclusions, statements.

CREATE TABLE "RevsharePartner" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "endpointUrl" TEXT NOT NULL,
    "payTo" TEXT NOT NULL,
    "rate" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "attributionWindowDays" INTEGER NOT NULL DEFAULT 30,
    "payoutThresholdUsd" TEXT NOT NULL DEFAULT '10',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RevsharePartner_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RevsharePartner_slug_key" ON "RevsharePartner"("slug");
CREATE INDEX "RevsharePartner_listingId_idx" ON "RevsharePartner"("listingId");
CREATE INDEX "RevsharePartner_endpointUrl_idx" ON "RevsharePartner"("endpointUrl");
CREATE INDEX "RevsharePartner_payTo_idx" ON "RevsharePartner"("payTo");
CREATE INDEX "RevsharePartner_enabled_idx" ON "RevsharePartner"("enabled");

CREATE TABLE "ReferralHit" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "agentId" TEXT,
    "wallet" TEXT,
    "hashedIp" TEXT,
    "userAgent" TEXT,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralHit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ReferralHit_partnerId_createdAt_idx" ON "ReferralHit"("partnerId", "createdAt");
CREATE INDEX "ReferralHit_listingId_idx" ON "ReferralHit"("listingId");
CREATE INDEX "ReferralHit_wallet_idx" ON "ReferralHit"("wallet");

CREATE TABLE "WalletAttribution" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "wallet" TEXT NOT NULL,
    "firstReferralAt" TIMESTAMP(3) NOT NULL,
    "firstChannel" TEXT NOT NULL,
    "agentId" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WalletAttribution_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WalletAttribution_partnerId_wallet_key" ON "WalletAttribution"("partnerId", "wallet");
CREATE INDEX "WalletAttribution_wallet_idx" ON "WalletAttribution"("wallet");

CREATE TABLE "RevshareExclusion" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT,
    "wallet" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevshareExclusion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RevshareExclusion_wallet_idx" ON "RevshareExclusion"("wallet");
CREATE INDEX "RevshareExclusion_partnerId_idx" ON "RevshareExclusion"("partnerId");

CREATE TABLE "RevshareStatement" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "grossUsd" TEXT NOT NULL,
    "shareUsd" TEXT NOT NULL,
    "rolloverInUsd" TEXT NOT NULL,
    "payoutUsd" TEXT NOT NULL,
    "rolloverOutUsd" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevshareStatement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RevshareStatement_partnerId_periodStart_periodEnd_key" ON "RevshareStatement"("partnerId", "periodStart", "periodEnd");
CREATE INDEX "RevshareStatement_partnerId_periodEnd_idx" ON "RevshareStatement"("partnerId", "periodEnd");

ALTER TABLE "ReferralHit" ADD CONSTRAINT "ReferralHit_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "RevsharePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WalletAttribution" ADD CONSTRAINT "WalletAttribution_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "RevsharePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RevshareExclusion" ADD CONSTRAINT "RevshareExclusion_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "RevsharePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RevshareStatement" ADD CONSTRAINT "RevshareStatement_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "RevsharePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RevsharePartner" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReferralHit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WalletAttribution" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RevshareExclusion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RevshareStatement" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pbb_app_full_access" ON "RevsharePartner" FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "pbb_app_full_access" ON "ReferralHit" FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "pbb_app_full_access" ON "WalletAttribution" FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "pbb_app_full_access" ON "RevshareExclusion" FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "pbb_app_full_access" ON "RevshareStatement" FOR ALL USING (true) WITH CHECK (true);
