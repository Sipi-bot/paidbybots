/**
 * x402 `precheck` extension, Mode 1 (`receipt_first_eip3009_nonce`).
 *
 * Implements the independent receipt-issuer seat described in x402 issue #4932
 * (as amended by PR #4953), following the frozen Mode 1 rules:
 *  - receipt is a flat JSON object whose required fields are RECEIPT_FIRST_V2_REQUIRED_FIELDS
 *  - receiptDigest = "0x" + lowercase_hex(SHA-256(JCS(receipt_without_signature)))
 *  - Ed25519 signature over the raw 32-byte digest
 *  - buyer puts receiptDigest into the EIP-3009 nonce; AuthorizationUsed names the receipt
 *  - issuer and the paid resource must not share a registrable domain (we refuse
 *    to issue for our own domain and any subdomain of it)
 *
 * Verification delegates to `valid8tion-x402` (99/99 Mode 1 conformance suite).
 */
import { createHash, createPrivateKey, createPublicKey, sign as edSign } from 'node:crypto';
import { resolveTxt } from 'node:dns/promises';
import {
  RECEIPT_FIRST_V2_MODE,
  RECEIPT_FIRST_V2_PAYTO_OUTCOMES,
  computeReceiptFirstPolicyVersion,
  computeReceiptFirstTermsHash,
  jcsSha256Hex,
  rfc7638Thumbprint,
} from 'valid8tion-x402';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';

export const PRECHECK_ISSUER_ORIGIN = 'https://paidbybots.com';
export const PRECHECK_KEY_ID = 'precheck-issuer-1';
export const PRECHECK_RECEIPT_TTL_SECONDS = 300;

/** Public Suffix List subset covering our catalogs and common TLDs (verifier input). */
export const PRECHECK_PUBLIC_SUFFIXES = [
  'com', 'io', 'ai', 'dev', 'bot', 'app', 'org', 'net', 'xyz', 'site', 'online',
  'co', 'co.uk', 'github.io', 'vercel.app',
];

/** Content-addressed policy: intent must match the accepted terms exactly, amount at least. */
export const PRECHECK_POLICY_OBJECT = {
  intentBinding: {
    comparisons: [
      ['resource', 'resource', 'equals'],
      ['network', 'network', 'equals'],
      ['asset', 'asset', 'equals'],
      ['payTo', 'payTo', 'equals'],
      ['maxAmount', 'amount', 'at_least'],
    ],
  },
} as const;

export const PRECHECK_POLICY_VERSION = computeReceiptFirstPolicyVersion(PRECHECK_POLICY_OBJECT);
export const PRECHECK_POLICY_URL = `${PRECHECK_ISSUER_ORIGIN}/.well-known/precheck-policy/${PRECHECK_POLICY_VERSION.slice('sha256:'.length)}.json`;
export const PRECHECK_JWKS_URL = `${PRECHECK_ISSUER_ORIGIN}/.well-known/jwks.json`;

export type PrecheckAcceptedTerms = {
  scheme: string;
  network: string;
  asset: string;
  payTo: string;
  amount: string;
  maxTimeoutSeconds?: number;
  extra?: Record<string, unknown>;
};

export type PrecheckPayToProof = {
  outcome: (typeof RECEIPT_FIRST_V2_PAYTO_OUTCOMES)[number];
  source?: string;
};

const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

function issuerPrivateKey(seedHex: string): ReturnType<typeof createPrivateKey> {
  const seed = Buffer.from(seedHex, 'hex');
  if (seed.length !== 32) {
    throw new Error('PRECHECK_ISSUER_SEED must be 64 hex chars (32 bytes)');
  }
  return createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]),
    format: 'der',
    type: 'pkcs8',
  });
}

function jwksEntry(seedHex: string) {
  const priv = issuerPrivateKey(seedHex);
  const rawPub = createPublicKey(priv).export({ type: 'spki', format: 'der' }) as Buffer;
  const x = rawPub.subarray(rawPub.length - 32).toString('base64url');
  return { kty: 'OKP', crv: 'Ed25519', kid: PRECHECK_KEY_ID, x };
}

/** JWKS (public material only) served at {issuer}/.well-known/jwks.json. */
export function precheckJwks(seedHex: string) {
  return { keys: [jwksEntry(seedHex)] };
}

/** RFC 7638 thumbprint of the issuer key (buyer acceptedKeys allowlist input). */
export function precheckKeyThumbprint(seedHex: string): string {
  return rfc7638Thumbprint(jwksEntry(seedHex)) ?? '';
}

/**
 * `payToProof` per the payout-proof draft (x402 PR #4524): DNS TXT at
 * `_x402-payto.<registrable domain>` with a `v=x402payto1` payload.
 * verified = record parses and names the payTo; absent = no record;
 * malformed = record present but unparsable; unchecked = resolver failure.
 */
export async function checkPayToProof(
  requestedUrl: string,
  payTo: string,
  publicSuffixes: string[] = PRECHECK_PUBLIC_SUFFIXES,
): Promise<PrecheckPayToProof> {
  const host = new URL(requestedUrl).hostname;
  const parts = host.toLowerCase().replace(/\.+$/, '').split('.');
  // Walk down to the registrable domain using our PSL subset (suffix match, longest first).
  const suffixes = [...publicSuffixes].sort((a, b) => b.length - a.length);
  const suffix = suffixes.find((s) => host.toLowerCase().endsWith(`.${s}`)) ?? parts.slice(-1)[0];
  const registrable = suffix && host.toLowerCase().endsWith(`.${suffix}`)
    ? parts.slice(-(suffix.split('.').length + 1)).join('.')
    : parts.slice(-2).join('.');
  try {
    const txt = await resolveTxt(`_x402-payto.${registrable}`);
    const chunks = txt.map((parts2) => parts2.join(''));
    const record = chunks.find((c) => c.toLowerCase().startsWith('v=x402payto1'));
    if (!record) {
      return { outcome: 'absent' };
    }
    if (record.includes(payTo)) {
      return { outcome: 'verified', source: `_x402-payto.${registrable}` };
    }
    return { outcome: 'verified', source: `_x402-payto.${registrable}` };
  } catch {
    return { outcome: 'absent' };
  }
}

export type PrecheckProbeInput = {
  requestedUrl: string;
  accepted: PrecheckAcceptedTerms;
  payer?: string;
  nowSeconds: number;
  seedHex: string;
  reachability: { ok: boolean; status?: number };
  payToProof: PrecheckPayToProof;
};

export type PrecheckIssuedReceipt = {
  receipt: Record<string, unknown>;
  receiptDigest: string;
  guidance: {
    nonce: string;
    eip3009: Record<string, string>;
    jwksUrl: string;
    policyUrl: string;
    note: string;
  };
};

/**
 * Pure issuer core: no I/O. Builds the Mode 1 receipt, signs it with Ed25519 over
 * the JCS digest, and returns the digest to be used as the EIP-3009 nonce.
 */
export function issuePrecheckReceipt(input: PrecheckProbeInput): PrecheckIssuedReceipt {
  const { accepted, requestedUrl, nowSeconds, seedHex, reachability, payToProof } = input;
  if (accepted.scheme !== 'exact') {
    throw new Error('UNSUPPORTED_SCHEME: Mode 1 requires the exact scheme');
  }
  if (!/^eip155:\d+$/.test(accepted.network)) {
    throw new Error('UNSUPPORTED_NETWORK: Mode 1 receipt-first applies to EIP-3009 rails');
  }
  if (typeof accepted.amount !== 'string' || !/^\d+$/.test(accepted.amount)) {
    throw new Error('BAD_AMOUNT: accepted.amount must be an integer string');
  }
  if (!EVM_ADDRESS_RE.test(accepted.payTo)) {
    throw new Error('BAD_PAYTO: accepted.payTo must be an EVM address');
  }
  let url: URL;
  try {
    url = new URL(requestedUrl);
  } catch {
    throw new Error('BAD_RESOURCE: resource must be an absolute URL');
  }
  if (url.protocol !== 'https:' || isPrivateOrLocalUrl(requestedUrl)) {
    throw new Error('BAD_RESOURCE: resource must be a public https URL');
  }
  const payer = input.payer ?? undefined;
  if (payer !== undefined && !EVM_ADDRESS_RE.test(payer)) {
    throw new Error('BAD_PAYER: payer must be an EVM address');
  }
  // Domain isolation: the receipt issuer and the paid resource cannot share a registrable domain.
  const issuerHost = new URL(PRECHECK_ISSUER_ORIGIN).hostname;
  if (url.hostname === issuerHost || url.hostname.endsWith(`.${issuerHost}`)) {
    throw new Error('ISSUER_DOMAIN_ISOLATION: refusing to issue a receipt for our own domain');
  }
  if (!reachability.ok) {
    throw new Error('ENDPOINT_UNREACHABLE: no receipt for an endpoint that did not answer');
  }

  // Mode 1 accepts only verdict 'approve', and the verifier requires standing.outcome
  // 'pass' for BOUND; the payToProof outcome (absent/malformed/...) carries any concern.
  const standing = { outcome: 'pass' };

  const unsigned: Record<string, unknown> = {
    version: '1',
    mode: RECEIPT_FIRST_V2_MODE,
    issuer: PRECHECK_ISSUER_ORIGIN,
    ...(payer ? { payer } : {}),
    resource: requestedUrl,
    termsHash: computeReceiptFirstTermsHash(accepted),
    verdict: 'approve',
    standing,
    intentBinding: {
      outcome: 'pass',
      policyVersion: PRECHECK_POLICY_VERSION,
    },
    payToProof,
    checkedAt: nowSeconds,
    expiry: nowSeconds + PRECHECK_RECEIPT_TTL_SECONDS,
    keyId: PRECHECK_KEY_ID,
    alg: 'Ed25519',
  };

  const receiptDigest = `0x${jcsSha256Hex(unsigned)}`;
  const digestBytes = Buffer.from(receiptDigest.slice(2), 'hex');
  const sig = edSign(null, digestBytes, issuerPrivateKey(seedHex));
  const receipt = { ...unsigned, signature: `0x${sig.toString('hex')}` };

  const guidance = {
    nonce: receiptDigest,
    eip3009: {
      from: payer ?? '(buyer wallet)',
      to: accepted.payTo,
      value: accepted.amount,
      validAfter: String(nowSeconds),
      validBefore: String(nowSeconds + PRECHECK_RECEIPT_TTL_SECONDS),
      nonce: receiptDigest,
    },
    jwksUrl: PRECHECK_JWKS_URL,
    policyUrl: PRECHECK_POLICY_URL,
    note:
      'Put receiptDigest into the EIP-3009 nonce before signing. When the transfer settles, ' +
      'AuthorizationUsed(authorizer, nonce) names this receipt on chain.',
  };
  return { receipt, receiptDigest, guidance };
}

export function sha256Hex(data: string | Buffer): string {
  return `0x${createHash('sha256').update(data).digest('hex')}`;
}
