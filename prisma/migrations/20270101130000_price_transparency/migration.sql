-- Price Transparency: snapshot declared listing terms so later probes can
-- compare the advertised price/network/payTo against the live 402.
-- Existing rows: the currently stored terms are the declared baseline
-- (that is what the directory shows agents today). priceMatchesListing is
-- recomputed by the next recheck pass.
ALTER TABLE "Listing" ADD COLUMN "declaredPriceUsd" TEXT;
ALTER TABLE "Listing" ADD COLUMN "declaredAsset" TEXT;
ALTER TABLE "Listing" ADD COLUMN "declaredNetwork" TEXT;
ALTER TABLE "Listing" ADD COLUMN "declaredPayTo" TEXT;
ALTER TABLE "Listing" ADD COLUMN "priceMismatchFields" TEXT;

UPDATE "Listing"
SET "declaredPriceUsd" = "priceUsd",
    "declaredAsset" = "asset",
    "declaredNetwork" = "network",
    "declaredPayTo" = "payTo"
WHERE "declaredPriceUsd" IS NULL;

CREATE INDEX "Listing_priceMatchesListing_idx" ON "Listing"("priceMatchesListing");
