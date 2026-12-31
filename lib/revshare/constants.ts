export const BASE_USDC_ADDRESS = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
export const BASE_CHAIN_ID = 8453;
export const USDC_DECIMALS = 6;
export const DEFAULT_ATTRIBUTION_WINDOW_DAYS = 30;
export const DEFAULT_PAYOUT_THRESHOLD_USD = '10';
export const DEFAULT_BASE_RPC_URL = 'https://base-rpc.publicnode.com';
export const FALLBACK_BASE_RPC_URLS = [
  'https://base-rpc.publicnode.com',
  'https://mainnet.base.org',
] as const;
export const STATEMENT_DAY_OF_MONTH = 5;

export const NEXUS_PARTNER = {
  slug: 'nexus',
  name: 'NEXUS Conductor',
  listingId: 'cmy0pp6vh000ytkwm7h24fi29',
  endpointUrl: 'https://gas-pulse.nexusconductor.com/v1/base/pretrade',
  payTo: '0x0e7e764ed71f805160de471a3449cfab3c7923c8',
  rate: '0.15',
  startDate: '2026-12-26T00:00:00.000Z',
  attributionWindowDays: 30,
  payoutThresholdUsd: '10',
} as const;

/** Hero listing payTo is the stored challenge wallet on listing hv0e67a0a2bc8bb39f46927a3. */
export const KRISTO_PARTNER = {
  slug: 'kristo',
  name: 'Kristo Intelligence',
  listingId: 'hv0e67a0a2bc8bb39f46927a3',
  endpointUrl: 'https://kristo-intelligence-api.onrender.com/api/v1/verify-seller',
  payTo: '0xb4fcf8ef52b5dc275924aed2bae94fe6cb7fc844',
  rate: '0.15',
  startDate: '2026-12-26T00:00:00.000Z',
  attributionWindowDays: 30,
  payoutThresholdUsd: '10',
} as const;

/** Hero listing payTo is the stored challenge wallet on listing cmy42f6ao00391u3jo9q3fl4z. */
export const SOORA_PARTNER = {
  slug: 'soora',
  name: 'Soora Fragrance API',
  listingId: 'cmy42f6ao00391u3jo9q3fl4z',
  endpointUrl: 'https://fragrance.xn--soora-pta.com/api/v1/recommendations/bundle',
  host: 'fragrance.xn--soora-pta.com',
  payTo: '0xb3d682ca2c3e7b7e69a74071e00f680f7c3c4b1f',
  rate: '0.15',
  startDate: '2026-12-26T00:00:00.000Z',
  attributionWindowDays: 30,
  payoutThresholdUsd: '10',
  attributionScope: 'host',
} as const;

export const REVSHARE_PARTNERS = [NEXUS_PARTNER, KRISTO_PARTNER, SOORA_PARTNER] as const;

/**
 * Boost-month commercial rule approved 26 Dec 2026.
 * Statement generation currently always computes the 15% share; it does not
 * apply this replacement. The rule is documented on /docs/partners.
 */
export const BOOST_MONTH_PAY_ON_PROOF_USD = '49';

/** Fast-track listing payments go to this operator wallet. */
export const OPERATOR_FAST_TRACK_PAY_TO = '0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2';

/** Previous operator wallet; payments from it remain excluded from revenue share. */
export const PREVIOUS_OPERATOR_PAY_TO = '0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85';

export const REFERRAL_CHANNELS = ['mcp', 'referral', 'click'] as const;
export type ReferralChannel = (typeof REFERRAL_CHANNELS)[number];

export const EXCLUSION_REASONS = [
  'seller_own',
  'operator',
  'verifier',
  'probe',
  'disputed',
] as const;
export type ExclusionReason = (typeof EXCLUSION_REASONS)[number];
