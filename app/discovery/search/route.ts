import { NextRequest, NextResponse } from 'next/server';
import { logRequest } from '@/lib/access-log';
import { prisma } from '@/lib/db';
import { directoryOrderBy } from '@/lib/ranking';
import { siteOrigin } from '@/lib/discovery-docs';
import { discoveryPageWindow, fastTrackDiscoveryItem, fastTrackMatchesQuery } from '@/lib/fast-track';
import { bazaarListingFields } from '@/lib/bazaar-listing';
import { publicListingAnd } from '@/lib/listing-kind';
import { BAZAAR_DOCUMENT_VERSION } from '@/lib/x402-version';
import { recordDiscoveryImpressions } from '@/lib/dashboard-stats';
import { applySellerRefresh, sellerRefreshDiscoveryItem, sellerRefreshSearchAdditions } from '@/lib/seller-refresh';
import { discoveryAttribution } from '@/lib/attribution-spec';
import { withLiveSellerPrices } from '@/lib/seller-live-refresh';

// Implements Bazaar-compatible /discovery/search endpoint
// Spec: https://github.com/x402-foundation/x402/blob/main/specs/extensions/bazaar.md

export async function GET(request: NextRequest) {
  await logRequest(request, { path: '/discovery/search', channel: 'rest' });
  try {
    const { searchParams } = new URL(request.url);
    
    const query = searchParams.get('q') || searchParams.get('query') || '';
    const requestedLimit = Math.min(parseInt(searchParams.get('limit') || '50'), 500);
    const cursor = searchParams.get('cursor');
    
    if (!query) {
      return NextResponse.json(
        { error: 'Query parameter required' },
        { status: 400 }
      );
    }
    
    // Parse cursor (offset)
    const offset = cursor ? parseInt(cursor) : 0;
    
    const terms = query.split(/\s+/).map((s) => s.trim()).filter(Boolean).slice(0, 6);
    const where = publicListingAnd({
      AND: terms.map((term) => ({
        OR: [
          { name: { contains: term, mode: 'insensitive' as const } },
          { description: { contains: term, mode: 'insensitive' as const } },
          { endpointUrl: { contains: term, mode: 'insensitive' as const } },
          { category: { contains: term, mode: 'insensitive' as const } },
        ],
      })),
    });
    
    const page = discoveryPageWindow(requestedLimit, offset, fastTrackMatchesQuery(query));
    const limit = page.limit;
    // Get results. The synthetic fast-track item occupies position 0 when it
    // matches, so database offsets shift by one after the first page.
    const listings = await prisma.listing.findMany({
      where,
      orderBy: directoryOrderBy(),
      take: page.dbLimit + 1, // Get one extra to check if there are more
      skip: page.dbOffset,
    });
    
    const hasMore = listings.length > page.dbLimit;
    await recordDiscoveryImpressions(prisma as any, listings.slice(0, page.dbLimit).map(l => l.id), 'discovery_search');
    const results = await withLiveSellerPrices(listings.slice(0, page.dbLimit).map(applySellerRefresh));
    
    // Transform to Bazaar search format
    const resources = results.map(listing => ({
      ...bazaarListingFields(listing),
      operator_type: listing.operatorType,
      sponsored: listing.sponsored && listing.operatorType !== 'first_party' && process.env.ENABLE_FEATURED === 'true' ? true : undefined,
      ...(listing.source
        ? {
            source: {
              type: listing.source,
              license: listing.sourceLicense || null,
              url: listing.sourceUrl || null,
            },
          }
        : {}),
    }));
    
    if (page.includeFastTrack) {
      resources.unshift(fastTrackDiscoveryItem(siteOrigin()));
    }

    // Seller refresh: routes the seller publishes in its own 402 but that are
    // not in the database. Only on the first page. Any stored row, including a
    // hidden or held one, suppresses the snapshot route.
    if (offset === 0) {
      const additions = await sellerRefreshSearchAdditions(
        query,
        resources.map((r: { resource: string }) => r.resource),
        async (urls) => {
          const rows = await prisma.listing.findMany({
            where: { endpointUrl: { in: urls } },
            select: { endpointUrl: true },
          });
          return new Set(rows.map((row) => row.endpointUrl));
        }
      );
      const extra = additions.map((route) => ({
        ...sellerRefreshDiscoveryItem(route, discoveryAttribution(siteOrigin())),
        operator_type: 'third_party',
      }));
      resources.push(...(extra as unknown as typeof resources));
    }

    const response: any = {
      x402Version: BAZAAR_DOCUMENT_VERSION,
      resources,
      partialResults: false, // We search our full catalog
      pagination: {
        limit,
        cursor: hasMore ? String(offset + limit) : null,
      },
    };
    
    return NextResponse.json(response);
  } catch (error) {
    console.error('Discovery search error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
