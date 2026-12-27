import { isLiveFreeListing, listingKindOf } from '@/lib/listing-kind';
import { isBazaarPayableNetwork } from '@/lib/payment-display';
import { bazaarX402Version } from '@/lib/x402-version';
import { discoveryAttribution } from '@/lib/attribution-spec';
import { siteOrigin } from '@/lib/discovery-docs';

type BazaarListing = {
  endpointUrl: string;
  method: string | null;
  description: string | null;
  x402Version: string | null;
  scheme: string | null;
  network: string | null;
  priceAtomic: string | null;
  asset: string | null;
  payTo: string | null;
  listingKind?: string | null;
  checkStatus?: string | null;
  verified402: boolean;
};

/** Free rows and networks outside the official x402 list stay discoverable, but they are not payable Bazaar accepts. */
export function bazaarAccepts(listing: BazaarListing): Array<Record<string, string>> {
  if (isLiveFreeListing(listing) || !listing.verified402) return [];
  if (!isBazaarPayableNetwork(listing.network)) return [];
  return [
    {
      scheme: listing.scheme || 'erc20',
      network: listing.network || 'eip155:8453',
      amount: listing.priceAtomic || '0',
      asset: listing.asset || 'USDC',
      payTo: listing.payTo || '',
    },
  ];
}

export function bazaarListingFields(listing: BazaarListing) {
  const free = isLiveFreeListing(listing);
  return {
    resource: listing.endpointUrl,
    type: listing.method?.toLowerCase() || 'get',
    x402Version: free ? 0 : bazaarX402Version(listing.x402Version),
    description: listing.description || '',
    accepts: bazaarAccepts(listing),
    listing_kind: listingKindOf(listing.listingKind),
    payable: !free && listing.verified402 && isBazaarPayableNetwork(listing.network),
    paid_mcp: listing.verified402 && listing.method === 'mcp-jsonrpc',
    attribution: discoveryAttribution(siteOrigin()),
  };
}
