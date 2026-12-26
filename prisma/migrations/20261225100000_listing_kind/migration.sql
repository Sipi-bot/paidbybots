-- Additive listing kind. Existing rows stay x402. Free rows never use verified402.
ALTER TABLE "Listing" ADD COLUMN "listingKind" TEXT NOT NULL DEFAULT 'x402';
CREATE INDEX "Listing_listingKind_idx" ON "Listing"("listingKind");
CREATE INDEX "Listing_listingKind_checkStatus_idx" ON "Listing"("listingKind", "checkStatus");
