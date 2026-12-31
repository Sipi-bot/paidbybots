import { generateKeyPairSync, verify, createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import {
  AUN_KEY_ID,
  AUN_QUOTE_URL,
  AUN_REGISTRATION_URL,
  buildRegistration,
  jcs,
  loadPartnerKey,
  normalizeBuyer,
  pilotRequestSha256,
  referralRequestSha256,
  registrationSigningBytes,
  runUnpaidStep1,
  sha256Hex,
} from '@/lib/aun-partner-step1';
import { POST, GET } from '@/app/api/admin/aun-calc-decimal-step1/route';

function pemPair() {
  const { privateKey } = generateKeyPairSync('ed25519');
  return privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
}

describe('AUN canonicalization and hashes', () => {
  it('JCS sorts keys recursively and keeps array order', () => {
    expect(jcs({ b: 1, a: { d: [2, 1], c: 'x' } })).toBe('{"a":{"c":"x","d":[2,1]},"b":1}');
  });
  it('JCS rejects non-integer numbers', () => {
    expect(() => jcs(1.5)).toThrow();
  });
  it('reproduces the 30 Dec pilot request hash', () => {
    expect(pilotRequestSha256()).toBe('3d5285b394474a2345554c8200bcb98ec5e6f38618db04bcf6d04e49c71e8f92');
  });
  it('reproduces the 30 Dec marker hash', () => {
    expect(sha256Hex('pbb-calc-decimal-00aa8a2222d29935e24febf52e91ce8b')).toBe(
      '8e41e4b929ab2f5686d6b72b37992b447652efff3f6c3d6ea224df19235ae963'
    );
  });
  it('normalizes buyer fields', () => {
    expect(normalizeBuyer({ company: ' Sipiteno Ltd ', country: ' cy ', vat_id: '  ' })).toEqual({
      company: 'Sipiteno Ltd',
      country: 'CY',
    });
    const a = referralRequestSha256({ resourceUrl: AUN_QUOTE_URL, contractSha256: 'f'.repeat(64), requestInput: {}, buyer: { company: 'X', country: 'de', vat_id: 'de1' } });
    const b = referralRequestSha256({ resourceUrl: AUN_QUOTE_URL, contractSha256: 'f'.repeat(64), requestInput: {}, buyer: { company: 'X', country: 'DE', vat_id: 'DE1' } });
    expect(a).toBe(b);
  });
  it('is deterministic', () => {
    expect(pilotRequestSha256()).toBe(pilotRequestSha256());
  });
});

describe('registration signing', () => {
  const pem = pemPair();
  const { key, keyId } = loadPartnerKey(pem);
  const built = buildRegistration({
    key,
    keyId,
    orderAttemptId: 'pbb-oa-test',
    marker: 'pbb-calc-decimal-0123456789abcdef',
    requestSha256: pilotRequestSha256(),
    issuedAt: new Date('2026-12-31T15:00:00.000Z'),
    validMinutes: 60,
  });
  it('signs the JCS array in spec field order and verifies', () => {
    const f = built.body;
    const expected = JSON.stringify([
      'AUN-REFERRAL-REGISTER/0.1',
      AUN_REGISTRATION_URL,
      'paidbybots',
      'calc-decimal',
      keyId,
      sha256Hex('pbb-oa-test'),
      sha256Hex('pbb-calc-decimal-0123456789abcdef'),
      pilotRequestSha256(),
      '2026-12-31T15:00:00.000Z',
      60,
    ]);
    expect(registrationSigningBytes(f).toString('utf8')).toBe(expected);
    const sig = Buffer.from(f.signature, 'base64url');
    expect(sig.length).toBe(64);
    expect(verify(null, Buffer.from(expected), createPublicKey(key), sig)).toBe(true);
  });
  it('rejects out-of-range validity and bad markers', () => {
    const base = { key, keyId, orderAttemptId: 'a', marker: 'pbb-calc-decimal-0123456789abcdef', requestSha256: pilotRequestSha256(), issuedAt: new Date() };
    expect(() => buildRegistration({ ...base, validMinutes: 61 })).toThrow();
    expect(() => buildRegistration({ ...base, validMinutes: 0 })).toThrow();
    expect(() => buildRegistration({ ...base, marker: 'bad marker!', validMinutes: 5 })).toThrow();
  });
});

type Call = { url: string; headers: Record<string, string>; body: unknown };

function mockFetch(opts: { regStatus?: number; regBody?: Record<string, unknown>; quoteStatus?: number; quoteBinding?: Partial<Record<string, string>>; rawQuote?: string }) {
  const calls: Call[] = [];
  const rawQuote = opts.rawQuote ?? Buffer.from(JSON.stringify({ x402Version: 2, accepts: [] })).toString('base64');
  const impl = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    const headers = Object.fromEntries(Object.entries(init.headers as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), headers, body });
    if (String(url) === AUN_REGISTRATION_URL) {
      return new Response(JSON.stringify(opts.regBody ?? { status: 'REGISTERED', scope: 'UNPAID_PILOT_ONLY', authorizes_payment: false, commission_enabled: false }), {
        status: opts.regStatus ?? 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    const marker = headers['x-aun-referral-id'];
    const binding = {
      format: 'AUN-REFERRAL-BINDING/0.1',
      marker_sha256: sha256Hex(marker),
      request_sha256: pilotRequestSha256(),
      quote_sha256: sha256Hex(rawQuote),
      expires_at: '2026-12-31T15:15:00.000Z',
      status: 'REPORTED',
      authorizes_payment: false,
      ...(opts.quoteBinding ?? {}),
    };
    return new Response(
      JSON.stringify({ referral_binding: binding, contract_binding: { contract_sha256: 'f56cc203cebc8afcd16950cc714e3980222db453615e33105fc838ab4ebb8d42', contract_pin: 'MATCHED', input_pin: 'MATCHED' }, aun: { executed: false, settlement_attempted: false } }),
      { status: opts.quoteStatus ?? 402, headers: { 'content-type': 'application/json', 'payment-required': rawQuote } }
    );
  }) as unknown as typeof fetch;
  return { impl, calls, rawQuote };
}

describe('unpaid step 1 flow (mocked network)', () => {
  const pem = pemPair();
  const base = { privateKeyPem: pem, orderAttemptId: 'pbb-oa-1', marker: 'pbb-calc-decimal-aaaaaaaaaaaaaaaa' };

  it('stops before any network call when the key is not the enrolled key', async () => {
    const m = mockFetch({});
    const rec = await runUnpaidStep1({ ...base, fetchImpl: m.impl });
    expect(rec.status).toBe('STOPPED');
    expect(rec.stop_reason).toBe('wrong signing key');
    expect(m.calls.length).toBe(0);
    expect(rec.key_id).not.toBe(AUN_KEY_ID);
  });
});

describe('unpaid step 1 happy and failure paths with a test key', () => {
  const pem = pemPair();
  const keyId = loadPartnerKey(pem).keyId;
  const base = { privateKeyPem: pem, orderAttemptId: 'pbb-oa-1', marker: 'pbb-calc-decimal-aaaaaaaaaaaaaaaa', expectedKeyId: keyId };

  it('registers once, requests one unpaid quote, returns verified hashes', async () => {
    const m = mockFetch({});
    const rec = await runUnpaidStep1({ ...base, fetchImpl: m.impl });
    expect(rec.status).toBe('QUOTE_RECORDED');
    expect(m.calls.map((c) => c.url)).toEqual([AUN_REGISTRATION_URL, AUN_QUOTE_URL]);
    expect(rec.order_attempt_sha256).toBe(sha256Hex('pbb-oa-1'));
    expect(rec.marker_sha256).toBe(sha256Hex(base.marker));
    expect(rec.request_sha256).toBe(pilotRequestSha256());
    expect(rec.quote_sha256).toBe(sha256Hex(m.rawQuote));
    expect(rec.quote_expires_at).toBe('2026-12-31T15:15:00.000Z');
    for (const c of m.calls) {
      expect(c.headers['payment-signature']).toBeUndefined();
      expect(c.headers['x-payment']).toBeUndefined();
    }
    expect(JSON.stringify(m.calls[0].body)).not.toContain(base.marker);
    expect(m.calls[1].headers['x-aun-referral-id']).toBe(base.marker);
  });

  it.each([400, 403, 409, 429, 503])('stops on registration HTTP %s and never requests a quote or retries', async (status) => {
    const m = mockFetch({ regStatus: status, regBody: { error: 'x' } });
    const rec = await runUnpaidStep1({ ...base, fetchImpl: m.impl });
    expect(rec.status).toBe('STOPPED');
    expect(m.calls.length).toBe(1);
  });

  it('stops when registration status is not REGISTERED', async () => {
    const m = mockFetch({ regBody: { status: 'PENDING' } });
    const rec = await runUnpaidStep1({ ...base, fetchImpl: m.impl });
    expect(rec.status).toBe('STOPPED');
    expect(m.calls.length).toBe(1);
  });

  it('stops on a quote digest mismatch', async () => {
    const m = mockFetch({ quoteBinding: { quote_sha256: '0'.repeat(64) } });
    const rec = await runUnpaidStep1({ ...base, fetchImpl: m.impl });
    expect(rec.status).toBe('STOPPED');
    expect(rec.stop_reason).toContain('quote_sha256');
  });

  it('stops when the quote is not HTTP 402 and does not retry', async () => {
    const m = mockFetch({ quoteStatus: 409 });
    const rec = await runUnpaidStep1({ ...base, fetchImpl: m.impl });
    expect(rec.status).toBe('STOPPED');
    expect(m.calls.length).toBe(2);
  });

  it('stops on a network error without retry', async () => {
    let n = 0;
    const impl = (async () => {
      n++;
      throw new Error('boom');
    }) as unknown as typeof fetch;
    const rec = await runUnpaidStep1({ ...base, fetchImpl: impl });
    expect(rec.status).toBe('STOPPED');
    expect(n).toBe(1);
  });
});

describe('admin route fails closed', () => {
  const OLD = { ...process.env };
  afterEach(() => {
    process.env = { ...OLD };
  });
  function req(body?: unknown, headers: Record<string, string> = {}) {
    return new NextRequest('https://paidbybots.com/api/admin/aun-calc-decimal-step1', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  it('401 without admin secret configured', async () => {
    delete process.env.ADMIN_SECRET;
    delete process.env.CRON_SECRET;
    const res = await POST(req({ action: 'status' }));
    expect(res.status).toBe(401);
  });
  it('401 with wrong bearer', async () => {
    process.env.ADMIN_SECRET = 's3cret';
    const res = await POST(req({ action: 'status' }, { authorization: 'Bearer nope' }));
    expect(res.status).toBe(401);
  });
  it('400 when a payment header is present', async () => {
    process.env.ADMIN_SECRET = 's3cret';
    const res = await POST(req({ action: 'step1' }, { authorization: 'Bearer s3cret', 'payment-signature': 'x' }));
    expect(res.status).toBe(400);
  });
  it('status reports missing key; step1 is 503 without key', async () => {
    process.env.ADMIN_SECRET = 's3cret';
    delete process.env.AUN_PARTNER_ED25519_PRIVATE_KEY;
    const s = await POST(req({ action: 'status' }, { authorization: 'Bearer s3cret' }));
    expect(s.status).toBe(200);
    expect((await s.json()).key).toBe('missing');
    const r = await POST(req({ action: 'step1', confirm: 'UNPAID_STEP1' }, { authorization: 'Bearer s3cret' }));
    expect(r.status).toBe(503);
  });
  it('step1 is 503 with a non-enrolled key and 409 when disabled', async () => {
    process.env.ADMIN_SECRET = 's3cret';
    process.env.AUN_PARTNER_ED25519_PRIVATE_KEY = pemPair();
    delete process.env.AUN_STEP1_ENABLED;
    const r = await POST(req({ action: 'step1', confirm: 'UNPAID_STEP1' }, { authorization: 'Bearer s3cret' }));
    expect(r.status).toBe(503);
    expect((await r.json()).key).toBe('wrong_key');
  });
  const realPem = process.env.AUN_TEST_REAL_PEM_PATH;
  (realPem ? it : it.skip)('with the enrolled key: status enrolled, step1 disabled gives 409, bad confirm 400', async () => {
    process.env.ADMIN_SECRET = 's3cret';
    process.env.AUN_PARTNER_ED25519_PRIVATE_KEY = readFileSync(realPem as string, 'utf8');
    delete process.env.AUN_STEP1_ENABLED;
    const s = await POST(req({ action: 'status' }, { authorization: 'Bearer s3cret' }));
    expect((await s.json()).key).toBe('enrolled');
    const r = await POST(req({ action: 'step1', confirm: 'UNPAID_STEP1' }, { authorization: 'Bearer s3cret' }));
    expect(r.status).toBe(409);
    process.env.AUN_STEP1_ENABLED = 'true';
    const c = await POST(req({ action: 'step1', confirm: 'no' }, { authorization: 'Bearer s3cret' }));
    expect(c.status).toBe(400);
    const rb = await POST(req({ action: 'readback', order_attempt_sha256: 'zz', marker_sha256: 'zz' }, { authorization: 'Bearer s3cret' }));
    expect(rb.status).toBe(400);
  });
  it('GET is 405', async () => {
    const r = await GET();
    expect(r.status).toBe(405);
  });
});
