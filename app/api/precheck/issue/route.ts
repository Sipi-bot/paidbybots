import { NextRequest, NextResponse } from 'next/server';
import {
  PRECHECK_POLICY_URL,
  PRECHECK_PUBLIC_SUFFIXES,
  PrecheckAcceptedTerms,
  checkPayToProof,
  issuePrecheckReceipt,
  precheckKeyThumbprint,
} from '@/lib/precheck-issuer';
import { issuerSeed } from '@/lib/precheck-runtime';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';

export const dynamic = 'force-dynamic';

const PROBE_TIMEOUT_MS = 4000;

export async function POST(request: NextRequest) {
  const seedHex = issuerSeed();
  if (!seedHex) {
    return NextResponse.json(
      { error: 'precheck issuer not configured (PRECHECK_ISSUER_SEED missing)' },
      { status: 503 },
    );
  }

  let body: {
    accepted?: PrecheckAcceptedTerms;
    requestedUrl?: string;
    payer?: string;
    skipReachabilityProbe?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'body must be JSON' }, { status: 400 });
  }

  const { accepted, requestedUrl } = body;
  if (!accepted || typeof accepted !== 'object' || !requestedUrl) {
    return NextResponse.json(
      { error: 'accepted (payment terms object) and requestedUrl are required' },
      { status: 400 },
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(requestedUrl);
  } catch {
    return NextResponse.json({ error: 'requestedUrl must be an absolute URL' }, { status: 400 });
  }
  if (parsed.protocol !== 'https:' || isPrivateOrLocalUrl(requestedUrl)) {
    return NextResponse.json(
      { error: 'requestedUrl must be a public https URL' },
      { status: 400 },
    );
  }

  // Endpoint liveness: the issuer only signs receipts for endpoints that answer.
  let reachability = { ok: true as boolean, status: 200 as number | undefined };
  if (!body.skipReachabilityProbe) {
    try {
      const res = await fetch(requestedUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        headers: { 'user-agent': 'paidbybots-precheck-issuer/1.0' },
      });
      reachability = { ok: res.status < 500, status: res.status };
    } catch {
      reachability = { ok: false, status: undefined };
    }
  }
  if (!reachability.ok) {
    return NextResponse.json(
      {
        error: 'ENDPOINT_UNREACHABLE',
        detail: 'No receipt is issued for an endpoint that did not answer the liveness probe.',
        status: reachability.status ?? null,
      },
      { status: 422 },
    );
  }

  let payToProof;
  try {
    payToProof = await checkPayToProof(requestedUrl, accepted.payTo ?? '');
  } catch {
    payToProof = { outcome: 'unchecked' as const };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  try {
    const issued = issuePrecheckReceipt({
      requestedUrl,
      accepted,
      payer: body.payer,
      nowSeconds,
      seedHex,
      reachability,
      payToProof,
    });
    return NextResponse.json({
      ...issued,
      keyThumbprint: precheckKeyThumbprint(seedHex),
      publicSuffixes: PRECHECK_PUBLIC_SUFFIXES,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'ISSUANCE_FAILED';
    const status = message.startsWith('ISSUER_DOMAIN_ISOLATION') ? 403 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function GET() {
  return NextResponse.json({
    service: 'x402 precheck receipt issuer (Mode 1 receipt_first_eip3009_nonce)',
    spec: 'x402-foundation/x402 issue #4932 as amended by PR #4953',
    usage: {
      'POST /api/precheck/issue': {
        body: { accepted: '{scheme,network,asset,payTo,amount,...}', requestedUrl: 'https://...', payer: '0x... (optional)' },
        returns: 'receipt + receiptDigest to use as the EIP-3009 nonce',
      },
      'POST /api/precheck/verify': {
        body: '{ receipt, accepted, authorization, requestedUrl, settledAt? }',
        returns: 'verdict {bound, result} using verifyReceiptFirstV2',
      },
    },
    policyUrl: PRECHECK_POLICY_URL,
    jwksUrl: 'https://paidbybots.com/.well-known/jwks.json',
    domainIsolation: 'receipts are never issued for resources on the issuer registrable domain',
  });
}
