import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { runTransparencyPass } from '@/lib/transparency-pass';

export const maxDuration = 300;

/**
 * Token-gated unpaid transparency probe pass. POST with
 * Authorization: Bearer $TRANSPARENCY_PASS_TOKEN. Writes only the
 * price-transparency fields; never sends a payment header or settles.
 */
export async function POST(request: NextRequest) {
  const token = process.env.TRANSPARENCY_PASS_TOKEN;
  if (!token || request.headers.get('authorization') !== `Bearer ${token}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const batch = Number(request.nextUrl.searchParams.get('batch') ?? '400');
  const concurrency = Number(request.nextUrl.searchParams.get('concurrency') ?? '8');
  try {
    const report = await runTransparencyPass(
      prisma as unknown as Parameters<typeof runTransparencyPass>[0],
      { batch, concurrency }
    );
    return NextResponse.json({
      success: true,
      probed: report.probed,
      match: report.match,
      mismatch: report.mismatch,
      noLive402: report.noLive402,
      mismatches: report.mismatches,
    });
  } catch (error) {
    console.error('Transparency pass error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
