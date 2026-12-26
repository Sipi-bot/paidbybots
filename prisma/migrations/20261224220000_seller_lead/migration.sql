-- CreateTable
CREATE TABLE "SellerLead" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consent" BOOLEAN NOT NULL,

    CONSTRAINT "SellerLead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SellerLead_email_idx" ON "SellerLead"("email");

-- CreateIndex
CREATE INDEX "SellerLead_domain_idx" ON "SellerLead"("domain");

-- CreateIndex
CREATE INDEX "SellerLead_createdAt_idx" ON "SellerLead"("createdAt");

-- Production pbb tables use RLS with a pbb_app_full_access policy per table.
ALTER TABLE "SellerLead" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pbb_app_full_access" ON "SellerLead"
  FOR ALL
  USING (true)
  WITH CHECK (true);
