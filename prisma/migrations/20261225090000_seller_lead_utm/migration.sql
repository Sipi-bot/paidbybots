-- Attribution columns for SellerLead. Existing rows stay valid with NULL UTMs.
ALTER TABLE "SellerLead" ADD COLUMN "utmSource" TEXT;
ALTER TABLE "SellerLead" ADD COLUMN "utmMedium" TEXT;
ALTER TABLE "SellerLead" ADD COLUMN "utmCampaign" TEXT;
ALTER TABLE "SellerLead" ADD COLUMN "utmContent" TEXT;
ALTER TABLE "SellerLead" ADD COLUMN "utmTerm" TEXT;
ALTER TABLE "SellerLead" ADD COLUMN "sourcePage" TEXT;
