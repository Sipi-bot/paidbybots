import { assetDecimalsForNetwork, atomicToDecimal, isBscUsdcAsset } from '@/lib/payment-display';

export type SourceFields = {
  operatorType: string;
  source: string | null;
  sourceLicense: string | null;
  sourceUrl: string | null;
};

export type SourceBadge = {
  label: string;
  href: string | null;
};

const LABELS: Record<string, string> = {
  x402_list: 'x402 List (CC BY 4.0)',
  nohumans: 'nohumans (CC BY 4.0)',
  mcp_registry: 'MCP Registry (CC0)',
  origin_file: 'Origin file',
  seller_submission: 'Seller submitted',
  open402: 'Open 402 Directory (MIT)',
  allagents: 'ALLAGENTS (CC BY 4.0)',
  pay_skills: 'pay.sh (MIT)',
};

const IMPORT_NAMES: Record<string, string> = {
  x402_list: 'x402 List',
  nohumans: 'nohumans',
  mcp_registry: 'MCP Registry',
  origin_file: 'an origin file',
  open402: 'Open 402 Directory',
  allagents: 'ALLAGENTS',
  pay_skills: 'pay.sh',
};

export function importedFromLabel(listing: Pick<SourceFields, 'operatorType' | 'source'>): string | null {
  if (listing.operatorType === 'first_party') return null;
  if (!listing.source || listing.source === 'seller_submission') return null;
  return IMPORT_NAMES[listing.source] ?? listing.source;
}

export function listingOriginLine(listing: Pick<SourceFields, 'operatorType' | 'source'> & { submittedAt: Date }): string | null {
  const source = importedFromLabel(listing);
  if (!source) return null;
  return `Imported from ${source} on ${listing.submittedAt.toISOString().slice(0, 10)} UTC`;
}

export function visiblePayment(listing: {
  priceUsd: string | null;
  priceAtomic?: string | null;
  asset: string | null;
  network: string | null;
  payTo: string | null;
}): { price: string | null; asset: string | null; network: string | null; payTo: string | null; show: boolean } {
  // Some seller submissions store the atomic amount in priceUsd (250000 for
  // 0.25 USDC). Prefer the atomic field converted with the asset decimals.
  const atomic = listing.priceAtomic?.trim();
  const fromAtomic = atomic && listing.asset && assetDecimalsForNetwork(listing.asset, listing.network) !== null && /^\d+$/.test(atomic)
    ? atomicToDecimal(atomic, listing.asset, listing.network)
    : null;
  const price = fromAtomic ?? (listing.priceUsd && listing.priceUsd.toLowerCase() !== 'unknown' ? listing.priceUsd : null);
  const displayAsset = isBscUsdcAsset(listing.asset) ? 'USDC' : listing.asset;
  const asset = price && displayAsset ? displayAsset : null;
  const network = listing.network?.trim() || null;
  const payTo = listing.payTo?.trim() || null;
  return { price, asset, network, payTo, show: Boolean(price || network || payTo) };
}

export function sourceAttribution(listing: SourceFields): SourceBadge | null {
  if (listing.operatorType === 'first_party') return null;
  if (!listing.source) return null;
  return {
    label: LABELS[listing.source] ?? listing.source,
    href: listing.sourceUrl,
  };
}
