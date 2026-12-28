import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { listingDb, upsertListing } from '@/lib/importers/persist';
import { runIngestSync } from '@/lib/ingest-sync';

export const maxDuration = 300;

// Manifest sync only: unpaid GETs of seller-published discovery files and the
// free 402 Index API. New rows land not_probed; the recheck cron probes them.
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const report = await runIngestSync({
      fetchImpl: fetch,
      save: (row) => upsertListing(listingDb(prisma), row),
    });
    return NextResponse.json({ success: true, ...report });
  } catch (error) {
    console.error('Ingest sync error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
