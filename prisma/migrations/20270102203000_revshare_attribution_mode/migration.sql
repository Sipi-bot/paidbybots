-- Add attributionMode to RevsharePartner (existing rows stay 'wallet_window')
-- and add RevshareMarkerEvent table for per-call X-PaidByBots-Ref + tx_hash matching.
ALTER TABLE "RevsharePartner" ADD COLUMN "attributionMode" TEXT NOT NULL DEFAULT 'wallet_window';

CREATE TABLE "RevshareMarkerEvent" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "marker" TEXT NOT NULL,
    "txHash" TEXT,
    "route" TEXT,
    "payerWallet" TEXT,
    "amountAtomic" TEXT,
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevshareMarkerEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RevshareMarkerEvent_marker_key" ON "RevshareMarkerEvent"("marker");
CREATE INDEX "RevshareMarkerEvent_partnerId_txHash_idx" ON "RevshareMarkerEvent"("partnerId", "txHash");

ALTER TABLE "RevshareMarkerEvent" ADD CONSTRAINT "RevshareMarkerEvent_partnerId_fkey"
    FOREIGN KEY ("partnerId") REFERENCES "RevsharePartner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RevshareMarkerEvent" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pbb_app_full_access" ON "RevshareMarkerEvent" FOR ALL USING (true) WITH CHECK (true);
