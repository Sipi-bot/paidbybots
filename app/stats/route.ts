import { NextRequest, NextResponse } from 'next/server';
import { logRequest } from '@/lib/access-log';
import { prisma } from '@/lib/db';
import { getPublicStats, type StatsDb } from '@/lib/stats';

export async function GET(request: NextRequest) {
  await logRequest(request, { path: '/stats', channel: 'meta' });
  try {
    const stats = await getPublicStats(prisma as unknown as StatsDb);
    return NextResponse.json(stats, {
      headers: { 'Cache-Control': 'public, max-age=60' },
    });
  } catch (error) {
    console.error('Stats error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
