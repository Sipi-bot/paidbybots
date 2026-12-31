-- Payment time for a manually activated 30-day Launch Boost. Nullable and backward compatible.
ALTER TABLE "Listing" ADD COLUMN "launchBoostPaidAt" TIMESTAMP(3);
