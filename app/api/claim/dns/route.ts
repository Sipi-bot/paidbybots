import { NextRequest, NextResponse } from 'next/server';
import { performDnsClaim } from '@/lib/claim-handlers';
import { logFunnel } from '@/lib/funnel';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const result = await performDnsClaim(body, 'claim');
  if (result.status === 200 && result.body && typeof result.body === 'object' && 'claimed' in result.body && result.body.claimed) {
    await logFunnel(request, 'claim_complete', '/api/claim/dns');
  }
  return NextResponse.json(result.body, { status: result.status });
}
