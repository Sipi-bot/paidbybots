-- PayTo portability (brief 20270101-pbb-payto-portability.md):
-- per-listing payTo history and the optional seller INFO answer to
-- "Can you change your payTo without re-registering?".
-- Additive only (vercel-build already runs prisma migrate deploy):
-- listingPayToHistory is [{ payTo, firstSeenAt, lastSeenAt }, ...];
-- payToChangeable is 'yes' | 'no' | 'unknown', INFO only, never blocks.
ALTER TABLE "Listing" ADD COLUMN "listingPayToHistory" JSONB;
ALTER TABLE "Listing" ADD COLUMN "payToChangeable" TEXT;
