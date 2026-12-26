import { NextRequest, NextResponse } from 'next/server';
import { createClaimToken } from '@/lib/claim-handlers';
import { logFunnel } from '@/lib/funnel';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const endpointUrl =
    body && typeof body === 'object' && typeof (body as { endpointUrl?: unknown }).endpointUrl === 'string'
      ? (body as { endpointUrl: string }).endpointUrl
      : '';
  const result = await createClaimToken(endpointUrl);
  if (result.status === 200) await logFunnel(request, 'claim_start', '/api/claim/generate-token');
  return NextResponse.json(result.body, { status: result.status });
}
