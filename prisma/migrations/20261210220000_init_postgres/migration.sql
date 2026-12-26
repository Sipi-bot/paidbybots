-- CreateTable
CREATE TABLE "Listing" (
    "id" TEXT NOT NULL,
    "endpointUrl" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'GET',
    "name" TEXT,
    "description" TEXT,
    "category" TEXT,
    "priceUsd" TEXT,
    "priceAtomic" TEXT,
    "asset" TEXT,
    "network" TEXT,
    "payTo" TEXT,
    "scheme" TEXT,
    "x402Version" TEXT,
    "operatorType" TEXT NOT NULL DEFAULT 'third_party',
    "source" TEXT,
    "sourceLicense" TEXT,
    "sourceUrl" TEXT,
    "claimed" BOOLEAN NOT NULL DEFAULT false,
    "claimedAt" TIMESTAMP(3),
    "claimMethod" TEXT,
    "claimProof" TEXT,
    "sellerContact" TEXT,
    "sellerWebsite" TEXT,
    "termsUrl" TEXT,
    "privacyUrl" TEXT,
    "contactEmail" TEXT,
    "sanctionsScreen" TIMESTAMP(3),
    "sanctionsPass" BOOLEAN,
    "hasOpenapi" BOOLEAN NOT NULL DEFAULT false,
    "hasWellKnownX402" BOOLEAN NOT NULL DEFAULT false,
    "hasLlmsTxt" BOOLEAN NOT NULL DEFAULT false,
    "hasArd" BOOLEAN NOT NULL DEFAULT false,
    "verified402" BOOLEAN NOT NULL DEFAULT false,
    "lastCheckedAt" TIMESTAMP(3),
    "checkStatus" TEXT,
    "checkMessage" TEXT,
    "priceMatchesListing" BOOLEAN,
    "payToStableSince" TIMESTAMP(3),
    "sponsored" BOOLEAN NOT NULL DEFAULT false,
    "featuredPaidTx" TEXT,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Listing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaimToken" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClaimToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessLog" (
    "id" TEXT NOT NULL,
    "hashedIp" TEXT NOT NULL,
    "periodHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "path" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "mcpTool" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaimHistory" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedBy" TEXT,

    CONSTRAINT "ClaimHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Listing_endpointUrl_key" ON "Listing"("endpointUrl");

-- CreateIndex
CREATE INDEX "Listing_category_idx" ON "Listing"("category");

-- CreateIndex
CREATE INDEX "Listing_verified402_idx" ON "Listing"("verified402");

-- CreateIndex
CREATE INDEX "Listing_operatorType_idx" ON "Listing"("operatorType");

-- CreateIndex
CREATE INDEX "Listing_claimed_idx" ON "Listing"("claimed");

-- CreateIndex
CREATE INDEX "Listing_sponsored_idx" ON "Listing"("sponsored");

-- CreateIndex
CREATE INDEX "Listing_network_idx" ON "Listing"("network");

-- CreateIndex
CREATE INDEX "Listing_asset_idx" ON "Listing"("asset");

-- CreateIndex
CREATE UNIQUE INDEX "ClaimToken_token_key" ON "ClaimToken"("token");

-- CreateIndex
CREATE INDEX "ClaimToken_listingId_idx" ON "ClaimToken"("listingId");

-- CreateIndex
CREATE INDEX "ClaimToken_token_idx" ON "ClaimToken"("token");

-- CreateIndex
CREATE INDEX "ClaimToken_expiresAt_idx" ON "ClaimToken"("expiresAt");

-- CreateIndex
CREATE INDEX "AccessLog_hashedIp_idx" ON "AccessLog"("hashedIp");

-- CreateIndex
CREATE INDEX "AccessLog_periodHash_idx" ON "AccessLog"("periodHash");

-- CreateIndex
CREATE INDEX "AccessLog_timestamp_idx" ON "AccessLog"("timestamp");

-- CreateIndex
CREATE INDEX "AccessLog_channel_idx" ON "AccessLog"("channel");

-- CreateIndex
CREATE INDEX "AccessLog_mcpTool_idx" ON "AccessLog"("mcpTool");

-- CreateIndex
CREATE INDEX "ClaimHistory_listingId_idx" ON "ClaimHistory"("listingId");

