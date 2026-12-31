-- Additive measurement fields for referral attribution.
-- Existing revshare partners stay billable. New measurement-only sellers are inserted with billable = false.
ALTER TABLE "RevsharePartner" ADD COLUMN "billable" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "RevsharePartner" ADD COLUMN "statementToken" TEXT;
CREATE UNIQUE INDEX "RevsharePartner_statementToken_key" ON "RevsharePartner"("statementToken");

ALTER TABLE "ReferralHit" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'proxy';
ALTER TABLE "ReferralHit" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
