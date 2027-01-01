import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { runPayToGuard, type PayToGuardListingDb } from '@/lib/payto-guard';

export const maxDuration = 300;

// Daily payTo safety sweep over all Base (eip155:8453) payTo addresses.
// Re-pins the holdlist first, then runs the same checks as the
// payto-hijack-scan (eth_getCode for EIP-7702 delegation allowlist, zero/burn
// rejection, AFG /api/planted) and holds dangerous listings. Auth follows the
// other cron routes: Bearer CRON_SECRET (set in the Vercel environment).
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const report = await runPayToGuard({
      listing: prisma.listing as unknown as PayToGuardListingDb,
    });
    return NextResponse.json({ success: true, ...report });
  } catch (error) {
    console.error('payTo guard error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
