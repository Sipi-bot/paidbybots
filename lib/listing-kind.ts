import type { Prisma } from '@prisma/client';

export const LISTING_KINDS = ['x402', 'mcp_free', 'api_free'] as const;
export type ListingKind = (typeof LISTING_KINDS)[number];

export const FREE_LISTING_KINDS = ['mcp_free', 'api_free'] as const;
export type FreeListingKind = (typeof FREE_LISTING_KINDS)[number];

export const LIVE_FREE_STATUS = 'live_free';

export function isListingKind(value: string | null | undefined): value is ListingKind {
  return value === 'x402' || value === 'mcp_free' || value === 'api_free';
}

export function isFreeListingKind(value: string | null | undefined): value is FreeListingKind {
  return value === 'mcp_free' || value === 'api_free';
}

export function listingKindOf(value: string | null | undefined): ListingKind {
  return isListingKind(value) ? value : 'x402';
}

/** Public directory rows: verified x402, or a free listing that passed the free probe. */
export function publicListingWhere(): Prisma.ListingWhereInput {
  return {
    OR: [
      { verified402: true },
      { listingKind: { in: [...FREE_LISTING_KINDS] }, checkStatus: LIVE_FREE_STATUS },
    ],
  };
}

export function publicListingAnd(...clauses: Prisma.ListingWhereInput[]): Prisma.ListingWhereInput {
  return { AND: [publicListingWhere(), ...clauses] };
}

export function isPublicListing(listing: {
  verified402: boolean;
  listingKind?: string | null;
  checkStatus?: string | null;
}): boolean {
  if (listing.verified402) return true;
  return isFreeListingKind(listing.listingKind) && listing.checkStatus === LIVE_FREE_STATUS;
}

export function isLiveFreeListing(listing: {
  listingKind?: string | null;
  checkStatus?: string | null;
}): boolean {
  return isFreeListingKind(listing.listingKind) && listing.checkStatus === LIVE_FREE_STATUS;
}

export function freeListingLabel(kind: string | null | undefined): string | null {
  if (kind === 'mcp_free') return 'Live MCP server (free)';
  if (kind === 'api_free') return 'Live API (no x402)';
  return null;
}

export function isPaidMcpListing(listing: {
  verified402?: boolean;
  method?: string | null;
}): boolean {
  return listing.verified402 === true && listing.method === 'mcp-jsonrpc';
}

export function paidListingLabel(listing: {
  verified402?: boolean;
  method?: string | null;
}): string | null {
  if (!listing.verified402) return null;
  return isPaidMcpListing(listing) ? 'paid x402 (MCP)' : 'Verified';
}

