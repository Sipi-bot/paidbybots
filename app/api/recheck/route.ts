import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { probeFreeListing } from '@/lib/free-probe';
import { isFreeListingKind } from '@/lib/listing-kind';
import { recheckConfig, runRecheck } from '@/lib/recheck';
import { probeX402Endpoint } from '@/lib/x402-probe';
import { checkBasePayTo, fetchAfgPlanted, makeGetCode } from '@/lib/payto-guard';
import { persistSellerRefresh } from '@/lib/seller-live-refresh';

export const maxDuration = 60;

// Unpaid probes only. probeX402Endpoint never sends a payment header or settles.
// Cron cadence is every 15 minutes so a batch of RECHECK_NEW_BATCH (default 25)
// can work through ~550 not_probed rows within a day. RECHECK_VERIFIED_BATCH
// (default 60) rechecks the oldest public rows first and covers ~9,329 listings
// in 39 hours, inside a 52s time budget and this 60s function limit.

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;

    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const report = await runRecheck({
      db: prisma as unknown as Parameters<typeof runRecheck>[0]['db'],
      probe: async (listing) => {
        if (isFreeListingKind(listing.listingKind)) {
          return probeFreeListing(listing);
        }
        return probeX402Endpoint(listing.endpointUrl, {
          listingKind: listing.listingKind,
          category: listing.category,
        });
      },
      config: recheckConfig(),
      // PayTo portability: re-run the payTo guard when a live recheck observes
      // a changed payTo address (lib/payto-portability.ts).
      checkPayTo: (payTo) =>
        checkBasePayTo(payTo, { getCode: makeGetCode(), afgPlanted: (address) => fetchAfgPlanted(address) }),
    });

    // Retry any remaining corrections for this seller; no-op once all are stored.
    let sellerRefresh = null;
    if (process.env.VERCEL_ENV === 'production') {
      try {
        sellerRefresh = await persistSellerRefresh({ listing: prisma.listing } as unknown as Parameters<typeof persistSellerRefresh>[0]);
      } catch (error) {
        console.error('402.com.tr refresh error:', error);
      }
    }

    return NextResponse.json({
      success: true,
      sellerRefresh,
      checked: report.checked,
      skipped: report.skipped,
      results: report.results,
    });
  } catch (error) {
    console.error('Recheck error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
