import { NextRequest, NextResponse } from 'next/server';
import { logRequest } from '@/lib/access-log';
import { prisma } from '@/lib/db';
import { directoryOrderBy } from '@/lib/ranking';
import { siteOrigin } from '@/lib/discovery-docs';
import { discoveryPageWindow, fastTrackAllowedByFilter, fastTrackDiscoveryItem } from '@/lib/fast-track';
import { bazaarListingFields } from '@/lib/bazaar-listing';
import { applySellerRefresh } from '@/lib/seller-refresh';
import { withLiveSellerPrices } from '@/lib/seller-live-refresh';
import { publicListingAnd, publicListingWhere } from '@/lib/listing-kind';
import { BAZAAR_DOCUMENT_VERSION } from '@/lib/x402-version';

// Implements Bazaar-compatible /discovery/resources endpoint
// Spec: https://github.com/x402-foundation/x402/blob/main/specs/extensions/bazaar.md

export async function GET(request: NextRequest) {
  await logRequest(request, { path: '/discovery/resources', channel: 'rest' });
  try {
    const { searchParams } = new URL(request.url);
    
    const requestedLimit = Math.min(parseInt(searchParams.get('limit') || '100'), 1000);
    const requestedOffset = parseInt(searchParams.get('offset') || '0');
    const network = searchParams.get('network'); // e.g., "eip155:8453"
    const asset = searchParams.get('asset'); // e.g., "USDC"
    
    const filters: Array<Record<string, string>> = [];
    if (network) filters.push({ network });
    if (asset) filters.push({ asset: asset.toUpperCase() });
    const where = filters.length > 0 ? publicListingAnd(...filters) : publicListingWhere();
    const page = discoveryPageWindow(requestedLimit, requestedOffset, fastTrackAllowedByFilter(network, asset));
    
    // Get total count
    const total = await prisma.listing.count({ where });
    
    // Get items
    const listings = await prisma.listing.findMany({
      where,
      orderBy: directoryOrderBy(),
      take: page.dbLimit,
      skip: page.dbOffset,
    });
    
    // Transform to Bazaar format
    const items = (await withLiveSellerPrices(listings.map(applySellerRefresh))).map(listing => {
      const item: any = {
        ...bazaarListingFields(listing),
        lastUpdated: listing.updatedAt.toISOString(),
      };
      
      // Add Bazaar extension
      item.extensions = {
        bazaar: {
          source: 'paidbybots',
          observed_at: listing.observedAt.toISOString(),
        },
      };
      
      // Add quality indicators
      item.quality = {
        verified_402: listing.verified402,
        last_checked: listing.lastCheckedAt?.toISOString() || null,
        price_matches_listing: listing.priceMatchesListing ?? null,
        price_stable_since: listing.payToStableSince?.toISOString() || null,
      };
      
      // Add operator info
      item.operator_type = listing.operatorType;
      
      // Add sponsored flag
      if (
        listing.sponsored &&
        listing.operatorType !== 'first_party' &&
        process.env.ENABLE_FEATURED === 'true'
      ) {
        item.sponsored = true;
      }
      
      // Add source attribution
      if (listing.source) {
        item.source = {
          type: listing.source,
          license: listing.sourceLicense || null,
          url: listing.sourceUrl || null,
        };
      }
      
      return item;
    });
    
    if (page.includeFastTrack) {
      items.unshift(fastTrackDiscoveryItem(siteOrigin()));
    }

    return NextResponse.json({
      x402Version: BAZAAR_DOCUMENT_VERSION,
      items,
      pagination: {
        limit: page.limit,
        offset: page.offset,
        total: total + page.totalDelta,
      },
    });
  } catch (error) {
    console.error('Discovery resources error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
