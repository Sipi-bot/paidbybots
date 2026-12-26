-- Directory and catalog pages sort verified rows by operator type, then URL or submittedAt.
-- submittedAt is only an index key. This migration does not update any timestamps.
CREATE INDEX "Listing_verified402_operatorType_endpointUrl_idx" ON "Listing"("verified402", "operatorType", "endpointUrl");

CREATE INDEX "Listing_verified402_operatorType_submittedAt_idx" ON "Listing"("verified402", "operatorType", "submittedAt" DESC);
