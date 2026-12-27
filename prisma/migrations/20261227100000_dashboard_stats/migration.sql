CREATE TABLE "ListingProbeHistory" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL,
    "verified402" BOOLEAN NOT NULL DEFAULT false,
    "priceUsd" TEXT,
    "priceAtomic" TEXT,
    "network" TEXT,
    "message" TEXT,
    CONSTRAINT "ListingProbeHistory_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ListingDiscoveryDaily" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "channel" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ListingDiscoveryDaily_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ListingProbeHistory_listingId_checkedAt_idx" ON "ListingProbeHistory"("listingId", "checkedAt" DESC);
CREATE INDEX "ListingProbeHistory_checkedAt_idx" ON "ListingProbeHistory"("checkedAt");
CREATE UNIQUE INDEX "ListingDiscoveryDaily_listingId_day_channel_key" ON "ListingDiscoveryDaily"("listingId", "day", "channel");
CREATE INDEX "ListingDiscoveryDaily_listingId_day_idx" ON "ListingDiscoveryDaily"("listingId", "day");
ALTER TABLE "ListingProbeHistory" ADD CONSTRAINT "ListingProbeHistory_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListingDiscoveryDaily" ADD CONSTRAINT "ListingDiscoveryDaily_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
