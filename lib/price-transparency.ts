/**
 * Price Transparency: compares what the directory declares for a listing
 * against what the endpoint actually returns in its live HTTP 402.
 *
 * Declared terms are snapshotted the first time a row is probed after this
 * feature ships (backfilled from the stored listing terms in the migration).
 * Live terms come from probeX402Endpoint during every recheck.
 *
 * A listing is Price Transparent when every declared field matches the live
 * 402 (amount within tolerance, same asset, network and payTo). Any mismatch
 * is reported field by field. Rows without a valid live 402 are "no 402".
 */

export type MismatchField = 'amount' | 'asset' | 'network' | 'payTo';

export type TransparencyTerms = {
  priceUsd?: string | null;
  /** Alias used by X402PaymentRequirements; compared as priceUsd. */
  price?: string | null;
  asset?: string | null;
  network?: string | null;
  payTo?: string | null;
};

export type TransparencyStatus = 'match' | 'mismatch' | 'no_402' | 'unknown';

export type TransparencyResult = {
  status: TransparencyStatus;
  mismatches: MismatchField[];
  declaredPriceUsd: string | null;
  livePriceUsd: string | null;
};

/** Relative tolerance for float-rounded USD price comparisons. */
const PRICE_TOLERANCE = 1e-9;

export function parsePriceUsd(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeNetwork(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function normalizePayTo(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function normalizeAsset(value: string | null | undefined): string {
  return (value ?? '').trim().toUpperCase();
}

export function compareDeclaredVsLive(
  declared: TransparencyTerms | null | undefined,
  live: TransparencyTerms | null | undefined
): TransparencyResult {
  const declaredPrice = declared?.priceUsd ?? null;
  const livePrice = live?.priceUsd ?? live?.price ?? null;
  if (!live || !live.payTo) {
    // No usable live 402: nothing to compare against.
    return { status: 'no_402', mismatches: [], declaredPriceUsd: declaredPrice, livePriceUsd: null };
  }
  if (!declared || (!declaredPrice && !declared.asset && !declared.network && !declared.payTo)) {
    return { status: 'unknown', mismatches: [], declaredPriceUsd: null, livePriceUsd: livePrice ?? null };
  }

  const mismatches: MismatchField[] = [];
  const declaredAmount = parsePriceUsd(declaredPrice);
  const liveAmount = parsePriceUsd(livePrice);
  if (declaredAmount === null || liveAmount === null) {
    if ((declaredPrice ?? '') !== (livePrice ?? '')) mismatches.push('amount');
  } else if (declaredAmount === 0 ? liveAmount !== 0 : Math.abs(declaredAmount - liveAmount) / declaredAmount > PRICE_TOLERANCE) {
    mismatches.push('amount');
  }
  if (normalizeAsset(declared.asset) !== normalizeAsset(live.asset)) mismatches.push('asset');
  if (normalizeNetwork(declared.network) !== normalizeNetwork(live.network)) mismatches.push('network');
  if (normalizePayTo(declared.payTo) !== normalizePayTo(live.payTo)) mismatches.push('payTo');

  return {
    status: mismatches.length === 0 ? 'match' : 'mismatch',
    mismatches,
    declaredPriceUsd: declaredPrice,
    livePriceUsd: livePrice ?? null,
  };
}

export const TRANSPARENCY_BADGE_LABEL = 'Price Transparent';

export function transparencyStatusLabel(status: TransparencyStatus): string {
  switch (status) {
    case 'match':
      return 'Declared price matches the live 402';
    case 'mismatch':
      return 'Live 402 differs from the declared listing';
    case 'no_402':
      return 'No valid 402 on the last check';
    default:
      return 'Not compared yet';
  }
}

/** Comma-separated mismatch fields stored on the Listing row. */
export function formatMismatchFields(mismatches: MismatchField[]): string | null {
  return mismatches.length > 0 ? mismatches.join(',') : null;
}

export function parseMismatchFields(value: string | null | undefined): MismatchField[] {
  if (!value) return [];
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part): part is MismatchField => ['amount', 'asset', 'network', 'payTo'].includes(part));
}
