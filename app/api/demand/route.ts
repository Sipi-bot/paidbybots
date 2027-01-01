import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_WINDOW_BLOCKS,
  MAX_WINDOW_BLOCKS,
  isValidAddress,
  makeRpc,
  scanDemand,
} from '@/lib/demand';

const cors = {
  'ACCESS-CONTROL-ALLOW-ORIGIN': '*',
  'ACCESS-CONTROL-ALLOW-METHODS': 'GET, OPTIONS',
  'ACCESS-CONTROL-EXPOSE-HEADERS': 'PAYMENT-REQUIRED, PAYMENT-RESPONSE',
};

const ipHits = new Map<string, { count: number; resetAt: number }>();
const LIMIT = 30;
const WINDOW_MS = 60 * 60 * 1000;

function limited(ip: string): boolean {
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || entry.resetAt < now) {
    ipHits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > LIMIT;
}

export async function GET(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (limited(ip)) {
    return NextResponse.json({ error: 'rate limit exceeded, retry in an hour' }, { status: 429, headers: cors });
  }
  const url = new URL(request.url);
  const payTo = url.searchParams.get('payTo');
  if (!isValidAddress(payTo)) {
    return NextResponse.json({ error: 'payTo must be a 20-byte hex address' }, { status: 400, headers: cors });
  }
  const windowParam = Number.parseInt(url.searchParams.get('windowBlocks') ?? '', 10);
  const windowBlocks = Number.isFinite(windowParam)
    ? Math.min(Math.max(windowParam, 1), MAX_WINDOW_BLOCKS)
    : DEFAULT_WINDOW_BLOCKS;
  try {
    const report = await scanDemand(payTo, makeRpc(), { windowBlocks });
    return NextResponse.json(report, {
      headers: { ...cors, 'CACHE-CONTROL': 'public, s-maxage=300, stale-while-revalidate=600' },
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'demand scan failed', detail: error instanceof Error ? error.message.slice(0, 200) : 'unknown' },
      { status: 502, headers: cors }
    );
  }
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}
