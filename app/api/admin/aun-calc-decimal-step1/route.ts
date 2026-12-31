import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminSecret } from '@/lib/revshare/admin-auth';
import {
  AUN_KEY_ID,
  loadPartnerKey,
  newMarker,
  newOrderAttemptId,
  readback,
  runUnpaidStep1,
  sha256Hex,
} from '@/lib/aun-partner-step1';

export const maxDuration = 60;

/**
 * Admin-only registered route for the Datenschaz calc-decimal unpaid pilot (step 1).
 *
 * Fail closed:
 *  - 401 unless Authorization: Bearer ADMIN_SECRET (falls back to CRON_SECRET).
 *  - 503 unless AUN_PARTNER_ED25519_PRIVATE_KEY holds the enrolled partner key.
 *  - 409 unless AUN_STEP1_ENABLED === 'true' (one-shot pilot switch; keep unset otherwise).
 *  - 400 if the request carries any payment header or an unknown action.
 * Never sends a payment, never retries, writes nothing to the database.
 *
 * Body: { "action": "step1", "confirm": "UNPAID_STEP1", "valid_minutes"?: 1..60 }
 *    or { "action": "readback", "order_attempt_sha256": "...", "marker_sha256": "..." }
 *    or { "action": "status" }
 */
const PAYMENT_HEADERS = ['payment-signature', 'x-payment', 'payment', 'payment-identifier'];

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function authorized(headers: Headers): boolean {
  const secret = adminSecret();
  if (!secret) return false;
  const header = headers.get('authorization') ?? '';
  return safeEqual(header, 'Bearer ' + secret);
}

function partnerPem(): string | null {
  const raw = process.env.AUN_PARTNER_ED25519_PRIVATE_KEY?.trim();
  if (!raw) return null;
  return raw.includes('-----BEGIN') ? raw.replace(/\\n/g, '\n') : Buffer.from(raw, 'base64').toString('utf8');
}

const NO_STORE = { 'cache-control': 'no-store' };

export async function POST(request: NextRequest) {
  if (!authorized(request.headers)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
  }
  if (PAYMENT_HEADERS.some((h) => request.headers.has(h))) {
    return NextResponse.json({ error: 'Payment headers are not accepted on the unpaid pilot route' }, { status: 400, headers: NO_STORE });
  }
  const pem = partnerPem();
  let keyState: 'missing' | 'invalid' | 'wrong_key' | 'enrolled' = 'missing';
  if (pem) {
    try {
      keyState = loadPartnerKey(pem).keyId === AUN_KEY_ID ? 'enrolled' : 'wrong_key';
    } catch {
      keyState = 'invalid';
    }
  }

  let body: Record<string, unknown> = {};
  const text = await request.text();
  if (text.length > 4096) return NextResponse.json({ error: 'Body too large' }, { status: 413, headers: NO_STORE });
  if (text.trim()) {
    if (!(request.headers.get('content-type') ?? '').includes('application/json')) {
      return NextResponse.json({ error: 'JSON required' }, { status: 415, headers: NO_STORE });
    }
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400, headers: NO_STORE });
    }
  }
  const action = typeof body.action === 'string' ? body.action : 'status';

  if (action === 'status') {
    return NextResponse.json(
      {
        route: 'aun-calc-decimal-step1',
        scope: 'UNPAID_PILOT_ONLY',
        key: keyState,
        step1_enabled: process.env.AUN_STEP1_ENABLED === 'true',
        payment_sent: false,
        authorizes_payment: false,
      },
      { headers: NO_STORE }
    );
  }

  if (keyState !== 'enrolled' || !pem) {
    return NextResponse.json({ error: 'Partner signing key not configured', key: keyState }, { status: 503, headers: NO_STORE });
  }

  if (action === 'readback') {
    const oa = String(body.order_attempt_sha256 ?? '');
    const mk = String(body.marker_sha256 ?? '');
    if (!/^[0-9a-f]{64}$/.test(oa) || !/^[0-9a-f]{64}$/.test(mk)) {
      return NextResponse.json({ error: 'order_attempt_sha256 and marker_sha256 must be 64 lowercase hex' }, { status: 400, headers: NO_STORE });
    }
    try {
      const result = await readback({ privateKeyPem: pem, orderAttemptSha256: oa, markerSha256: mk });
      return NextResponse.json(result, { status: 200, headers: NO_STORE });
    } catch (e) {
      return NextResponse.json({ error: 'Readback unconfirmed; no retry', detail: e instanceof Error ? e.message : String(e) }, { status: 503, headers: NO_STORE });
    }
  }

  if (action !== 'step1') {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400, headers: NO_STORE });
  }
  if (body.confirm !== 'UNPAID_STEP1') {
    return NextResponse.json({ error: 'confirm must be UNPAID_STEP1' }, { status: 400, headers: NO_STORE });
  }
  if (process.env.AUN_STEP1_ENABLED !== 'true') {
    return NextResponse.json({ error: 'Step 1 is disabled' }, { status: 409, headers: NO_STORE });
  }
  const validMinutes = body.valid_minutes === undefined ? 60 : Number(body.valid_minutes);
  if (!Number.isInteger(validMinutes) || validMinutes < 1 || validMinutes > 60) {
    return NextResponse.json({ error: 'valid_minutes must be an integer 1..60' }, { status: 400, headers: NO_STORE });
  }

  const orderAttemptId = newOrderAttemptId();
  const marker = newMarker();
  // Log only digests before any network call, so a crash can still be reconciled via readback.
  console.info('aun-step1 start', JSON.stringify({ order_attempt_sha256: sha256Hex(orderAttemptId), marker_sha256: sha256Hex(marker) }));
  const record = await runUnpaidStep1({ privateKeyPem: pem, orderAttemptId, marker, validMinutes });
  console.info('aun-step1 end', JSON.stringify({ status: record.status, order_attempt_sha256: record.order_attempt_sha256, marker_sha256: record.marker_sha256, quote_sha256: record.quote_sha256 }));
  return NextResponse.json(record, { status: record.status === 'QUOTE_RECORDED' ? 200 : 502, headers: NO_STORE });
}

export async function GET() {
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405, headers: { ...NO_STORE, allow: 'POST' } });
}
