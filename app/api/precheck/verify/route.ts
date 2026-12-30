import { NextRequest, NextResponse } from 'next/server';
import {
  PRECHECK_POLICY_OBJECT,
  PRECHECK_PUBLIC_SUFFIXES,
} from '@/lib/precheck-issuer';
import { precheckJwks } from '@/lib/precheck-issuer';
import { issuerSeed } from '@/lib/precheck-runtime';
import { verifyReceiptFirstV2 } from 'valid8tion-x402';

export const dynamic = 'force-dynamic';

type VerifyBody = {
  receipt?: Record<string, unknown>;
  accepted?: Record<string, unknown>;
  authorization?: Record<string, unknown>;
  requestedUrl?: string;
  settledAt?: number;
};

/**
 * Offline Mode 1 verification with our issuer material (JWKS + pinned policy).
 * Mirrors what any buyer-side verifier does with verifyReceiptFirstV2.
 */
export async function POST(request: NextRequest) {
  const seedHex = issuerSeed();
  if (!seedHex) {
    return NextResponse.json({ error: 'precheck verifier not configured' }, { status: 503 });
  }

  let body: VerifyBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'body must be JSON' }, { status: 400 });
  }
  const { receipt, accepted, authorization, requestedUrl } = body;
  if (!receipt || !accepted || !authorization || !requestedUrl) {
    return NextResponse.json(
      { error: 'receipt, accepted, authorization and requestedUrl are required' },
      { status: 400 },
    );
  }

  const verdict = verifyReceiptFirstV2({
    receipt: receipt as never,
    accepted: accepted as never,
    authorization: authorization as never,
    requestedUrl,
    settledAt: typeof body.settledAt === 'number' ? body.settledAt : Math.floor(Date.now() / 1000),
    jwks: precheckJwks(seedHex) as never,
    policyObject: PRECHECK_POLICY_OBJECT as never,
    publicSuffixes: PRECHECK_PUBLIC_SUFFIXES,
  });

  return NextResponse.json({
    bound: verdict.bound,
    result: verdict.result,
    issuer: (verdict as { issuer?: string }).issuer,
    keyThumbprint: (verdict as { keyThumbprint?: string }).keyThumbprint,
  });
}
