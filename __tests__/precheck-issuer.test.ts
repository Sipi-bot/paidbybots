import {
  PRECHECK_POLICY_OBJECT,
  PRECHECK_POLICY_VERSION,
  PRECHECK_PUBLIC_SUFFIXES,
  issuePrecheckReceipt,
  precheckJwks,
  precheckKeyThumbprint,
} from '@/lib/precheck-issuer';
import { issuerSeed } from '@/lib/precheck-runtime';
import { verifyReceiptFirstV2 } from 'valid8tion-x402';

jest.mock('@/lib/ssrf', () => ({
  isPrivateOrLocalUrl: jest.fn((url: string) => /localhost|127\.0\.0\.1|10\.|192\.168\./.test(url)),
}));

const SEED = 'a'.repeat(32) + 'b'.repeat(32);
const NOW = 1798300000;

const ACCEPTED = {
  scheme: 'exact',
  network: 'eip155:8453',
  asset: '0xa1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1',
  payTo: '0xb2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2',
  amount: '10000',
  maxTimeoutSeconds: 300,
  extra: { name: 'USD Coin', version: '2' },
};

const ABSENT_PROOF = { outcome: 'absent' as const };
const REACHABLE = { ok: true, status: 200 };

function authorizationFor(receiptDigest: string, expiry: number) {
  return {
    from: '0xc3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3',
    to: ACCEPTED.payTo,
    value: ACCEPTED.amount,
    validAfter: String(NOW),
    validBefore: String(expiry),
    nonce: receiptDigest,
  };
}

function issueAndVerify(opts?: { nonceOverride?: string }) {
  const issued = issuePrecheckReceipt({
    requestedUrl: 'https://seller.example/data',
    accepted: ACCEPTED,
    payer: '0xc3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3',
    nowSeconds: NOW,
    seedHex: SEED,
    reachability: REACHABLE,
    payToProof: ABSENT_PROOF,
  });
  const authorization = authorizationFor(
    opts?.nonceOverride ?? issued.receiptDigest,
    issued.receipt.expiry as number,
  );
  const verdict = verifyReceiptFirstV2({
    receipt: issued.receipt as never,
    accepted: ACCEPTED as never,
    authorization: authorization as never,
    requestedUrl: 'https://seller.example/data',
    settledAt: NOW + 60,
    jwks: precheckJwks(SEED) as never,
    policyObject: PRECHECK_POLICY_OBJECT as never,
    publicSuffixes: PRECHECK_PUBLIC_SUFFIXES,
  });
  return { issued, verdict };
}

describe('precheck issuer (Mode 1 receipt_first_eip3009_nonce)', () => {
  it('roundtrips: issued receipt verifies BOUND with the digest as nonce', () => {
    const { issued, verdict } = issueAndVerify();
    expect(issued.receiptDigest).toMatch(/^0x[0-9a-f]{64}$/);
    expect(issued.receipt.mode).toBe('receipt_first_eip3009_nonce');
    expect(issued.receipt.intentBinding).toEqual({
      outcome: 'pass',
      policyVersion: PRECHECK_POLICY_VERSION,
    });
    expect(issued.guidance.eip3009.nonce).toBe(issued.receiptDigest);
    expect(verdict.bound).toBe(true);
    expect(verdict.result).toBe('BOUND');
  });

  it('key thumbprint is a stable RFC 7638 value (base64url)', () => {
    expect(precheckKeyThumbprint(SEED)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(precheckKeyThumbprint(SEED)).toBe(precheckKeyThumbprint(SEED));
  });

  it('rejects a nonce that is not the receipt digest', () => {
    const { verdict } = issueAndVerify({ nonceOverride: '0x' + '11'.repeat(32) });
    expect(verdict.bound).toBe(false);
    expect(verdict.result).toBe('NONCE_NOT_RECEIPT_DIGEST');
  });

  it('refuses to issue for the issuer registrable domain (isolation)', () => {
    expect(() =>
      issuePrecheckReceipt({
        requestedUrl: 'https://paidbybots.com/api/catalog',
        accepted: ACCEPTED,
        nowSeconds: NOW,
        seedHex: SEED,
        reachability: REACHABLE,
        payToProof: ABSENT_PROOF,
      }),
    ).toThrow(/ISSUER_DOMAIN_ISOLATION/);
  });

  it('refuses to issue for a subdomain of the issuer domain', () => {
    expect(() =>
      issuePrecheckReceipt({
        requestedUrl: 'https://api.paidbybots.com/x',
        accepted: ACCEPTED,
        nowSeconds: NOW,
        seedHex: SEED,
        reachability: REACHABLE,
        payToProof: ABSENT_PROOF,
      }),
    ).toThrow(/ISSUER_DOMAIN_ISOLATION/);
  });

  it('refuses non-https and private resources', () => {
    expect(() =>
      issuePrecheckReceipt({
        requestedUrl: 'http://seller.example/data',
        accepted: ACCEPTED,
        nowSeconds: NOW,
        seedHex: SEED,
        reachability: REACHABLE,
        payToProof: ABSENT_PROOF,
      }),
    ).toThrow(/BAD_RESOURCE/);
  });

  it('refuses unreachable endpoints', () => {
    expect(() =>
      issuePrecheckReceipt({
        requestedUrl: 'https://seller.example/data',
        accepted: ACCEPTED,
        nowSeconds: NOW,
        seedHex: SEED,
        reachability: { ok: false },
        payToProof: ABSENT_PROOF,
      }),
    ).toThrow(/ENDPOINT_UNREACHABLE/);
  });

  it('verdict is always approve + standing pass; concern rides on payToProof', () => {
    const { issued } = issueAndVerify();
    expect(issued.receipt.verdict).toBe('approve');
    expect(issued.receipt.standing).toEqual({ outcome: 'pass' });
    expect(issued.receipt.payToProof).toEqual({ outcome: 'absent' });
  });

  it('runs the issuer against the runtime seed accessor', () => {
    process.env.PRECHECK_ISSUER_SEED = SEED;
    expect(issuerSeed()).toBe(SEED);
    process.env.PRECHECK_ISSUER_SEED = 'nothex';
    expect(issuerSeed()).toBeNull();
    delete process.env.PRECHECK_ISSUER_SEED;
  });

  it('published static JWKS matches the production seed from .env.local', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const envPath = path.join(process.cwd(), '.env.local');
    const env = fs.existsSync(envPath)
      ? Object.fromEntries(
          fs
            .readFileSync(envPath, 'utf8')
            .split('\n')
            .filter((l: string) => l.includes('=') && !l.trim().startsWith('#'))
            .map((l: string) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
        )
      : {};
    if (!env.PRECHECK_ISSUER_SEED) {
      console.warn('PRECHECK_ISSUER_SEED not present in .env.local; JWKS match test skipped');
      return;
    }
    const pub = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'public/.well-known/jwks.json'), 'utf8'),
    );
    expect(pub).toEqual(precheckJwks(env.PRECHECK_ISSUER_SEED));
  });
});
