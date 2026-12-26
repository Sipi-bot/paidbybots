import { NextRequest, NextResponse } from 'next/server';
import { performDnsClaim, performSignatureClaim, performWellKnownClaim } from '@/lib/claim-handlers';

type RemovalMethod = 'well_known' | 'dns' | 'eip191';

function methodOf(body: unknown): RemovalMethod | null {
  if (!body || typeof body !== 'object') return null;
  const method = (body as { method?: unknown }).method;
  if (method === 'well_known' || method === 'dns' || method === 'eip191') return method;
  return null;
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const method = methodOf(body);
  if (!method) {
    return NextResponse.json(
      { error: 'method must be well_known, dns, or eip191' },
      { status: 400 }
    );
  }

  const result =
    method === 'well_known'
      ? await performWellKnownClaim(body, 'removal')
      : method === 'dns'
        ? await performDnsClaim(body, 'removal')
        : await performSignatureClaim(body, 'removal');

  return NextResponse.json(result.body, { status: result.status });
}
