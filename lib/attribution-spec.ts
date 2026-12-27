export const ATTRIBUTION_HEADER = 'X-PaidByBots-Ref';
export const ATTRIBUTION_SPEC_PATH = '/attribution-spec';
export const ATTRIBUTION_SPEC_VERSION = '1.0';

/**
 * Marker format: pbb_<seller>_<campaign>_<nonce>
 * Seller and campaign are lowercase slugs with hyphens, never underscores,
 * so the underscore stays an unambiguous delimiter. The nonce is 16 to 64
 * lowercase alphanumeric characters. PaidByBots issues 32 hex characters.
 */
export const ATTRIBUTION_MARKER_PATTERN =
  /^pbb_([a-z0-9][a-z0-9-]{0,47})_([a-z0-9][a-z0-9-]{0,47})_([a-z0-9]{16,64})$/;

export type AttributionMarker = {
  seller: string;
  campaign: string;
  nonce: string;
  value: string;
};

export function parseAttributionMarker(value: string | null | undefined): AttributionMarker | null {
  if (!value) return null;
  const match = ATTRIBUTION_MARKER_PATTERN.exec(value.trim());
  if (!match) return null;
  return { seller: match[1], campaign: match[2], nonce: match[3], value: value.trim() };
}

export function attributionSegment(value: string, fallback: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return cleaned || fallback;
}

export function makeAttributionMarker(
  seller: string,
  campaign: string,
  nonce: string = globalThis.crypto.randomUUID().replace(/-/g, '')
): string {
  const cleanNonce = nonce.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
  if (cleanNonce.length < 16) {
    throw new Error('Attribution nonce must be at least 16 alphanumeric characters');
  }
  return `pbb_${attributionSegment(seller, 'seller')}_${attributionSegment(campaign, 'referral')}_${cleanNonce}`;
}

/**
 * A supplied marker is forwarded unchanged only when it parses and names the
 * same seller. Anything else is replaced with a marker PaidByBots issues, so
 * a buyer cannot invent attribution for a different seller.
 */
export function resolveAttributionMarker(input: {
  supplied: string | null | undefined;
  seller: string;
  campaign: string;
}): string {
  const seller = attributionSegment(input.seller, 'seller');
  const parsed = parseAttributionMarker(input.supplied);
  if (parsed && parsed.seller === seller) return parsed.value;
  return makeAttributionMarker(seller, input.campaign);
}

export function attributionSpecUrl(origin: string): string {
  return `${origin.replace(/\/$/, '')}${ATTRIBUTION_SPEC_PATH}`;
}

/**
 * Discovery flag. revshare_ready is true only after a seller has passed the
 * flagged test in the spec: header logged on an unpaid 402, then a settled
 * flagged test transaction matched to that marker. Until then it is false,
 * including for sellers with a separate written revshare agreement.
 */
export function discoveryAttribution(origin: string, revshareReady = false) {
  return {
    header: ATTRIBUTION_HEADER,
    spec_url: attributionSpecUrl(origin),
    revshare_ready: revshareReady,
  };
}

/**
 * Signed receipt schema, version 1. This is a specification only. No signing
 * key is published yet, so no receipt can be verified against a PaidByBots
 * key today and no commission depends on a signed receipt.
 */
export const SIGNED_RECEIPT_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://paidbybots.com/attribution-spec#signed-receipt-v1',
  title: 'PaidByBots signed attribution receipt, version 1',
  type: 'object',
  additionalProperties: false,
  required: [
    'receipt_version',
    'attribution_ref',
    'seller',
    'campaign',
    'endpoint_url',
    'method',
    'network',
    'asset',
    'amount_atomic',
    'pay_to',
    'payer',
    'tx_hash',
    'settled_at',
    'test',
    'issued_at',
    'key_id',
    'signature_algorithm',
    'signature',
  ],
  properties: {
    receipt_version: { const: '1' },
    attribution_ref: {
      type: 'string',
      pattern: '^pbb_[a-z0-9][a-z0-9-]{0,47}_[a-z0-9][a-z0-9-]{0,47}_[a-z0-9]{16,64}$',
    },
    seller: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,47}$' },
    campaign: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,47}$' },
    endpoint_url: { type: 'string', format: 'uri' },
    method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] },
    network: { type: 'string', description: 'CAIP-2 network, for example eip155:8453' },
    asset: { type: 'string', description: 'Asset contract address or symbol as settled' },
    amount_atomic: { type: 'string', pattern: '^[0-9]+$' },
    pay_to: { type: 'string' },
    payer: { type: 'string' },
    tx_hash: { type: 'string', pattern: '^0x[0-9a-fA-F]{64}$' },
    settled_at: { type: 'string', format: 'date-time' },
    test: { type: 'boolean' },
    issued_at: { type: 'string', format: 'date-time' },
    key_id: { type: 'string' },
    signature_algorithm: { const: 'Ed25519' },
    signature: {
      type: 'string',
      description: 'Base64url Ed25519 signature over the canonical JSON of every field except signature',
    },
  },
} as const;
