import { NextRequest, NextResponse } from 'next/server';
import { logRequest } from '@/lib/access-log';
import { catalogNextOffset, catalogOrderBy, catalogTransparencyFilter, catalogWindow, transparencyWhere } from '@/lib/catalog';
import { prisma } from '@/lib/db';
import { applySellerRefresh } from '@/lib/seller-refresh';
import { withLiveSellerPrices } from '@/lib/seller-live-refresh';
import { listingKindOf, publicListingWhere } from '@/lib/listing-kind';
import { attributionSpecUrl, discoveryAttribution } from '@/lib/attribution-spec';
import { siteOrigin } from '@/lib/discovery-docs';
import { referralUrl } from '@/lib/revshare/partners';
import { payToPortabilityPublic } from '@/lib/payto-portability';

export async function GET(request: NextRequest) {
  await logRequest(request, { path: '/api/catalog', channel: 'rest' });
  try {
    const { limit, offset } = catalogWindow(request.nextUrl.searchParams);
    const transparent = catalogTransparencyFilter(request.nextUrl.searchParams);
    const where = { ...publicListingWhere(), ...transparencyWhere(transparent) };
    const [total, storedListings] = await Promise.all([
      prisma.listing.count({ where }),
      prisma.listing.findMany({
        where,
        // Operator-owned (first_party) rows first, disclosed on /conflict-of-interest.
        // submittedAt is the stored timestamp, read for order only.
        orderBy: catalogOrderBy(),
        take: limit,
        skip: offset,
        select: {
          id: true,
          endpointUrl: true,
          name: true,
          description: true,
          category: true,
          priceUsd: true,
          priceAtomic: true,
          asset: true,
          network: true,
          payTo: true,
          priceMatchesListing: true,
          priceMismatchFields: true,
          declaredPriceUsd: true,
          sellerWebsite: true,
          verified402: true,
          listingKind: true,
          method: true,
          lastCheckedAt: true,
          checkStatus: true,
          sponsored: true,
          operatorType: true,
          source: true,
          sourceLicense: true,
          sourceUrl: true,
          submittedAt: true,
          payToStableSince: true,
          payToChangeable: true,
        },
      }),
    ]);

    const listings = await withLiveSellerPrices(storedListings.map((listing) => applySellerRefresh(listing)));

    return NextResponse.json({
      version: '1.0',
      license: 'CC BY 4.0',
      attribution: 'PaidByBots (https://paidbybots.com)',
      attribution_spec_url: attributionSpecUrl(siteOrigin()),
      generated: new Date().toISOString(),
      count: total,
      count_definition: 'public listings: verified402 only',
      returned: listings.length,
      limit,
      offset,
      next_offset: catalogNextOffset(offset, listings.length, total),
      listings: listings.map((listing) => ({
        id: listing.id,
        endpoint_url: listing.endpointUrl,
        name: listing.name,
        description: listing.description,
        category: listing.category,
        payment: {
          price_usd: listing.priceUsd,
          price_atomic: listing.priceAtomic,
          asset: listing.asset,
          network: listing.network,
          pay_to: listing.payTo,
          // PayTo portability (INFO only): stable-since timestamp when known,
          // plus the neutral seller capability answer when it was stored.
          ...payToPortabilityPublic(listing),
        },
        seller: {
          website: listing.sellerWebsite,
        },
        listing_kind: listingKindOf(listing.listingKind),
        method: listing.method,
        verification: {
          verified_402: listing.verified402,
          last_checked: listing.lastCheckedAt,
          status: listing.checkStatus,
          paid_mcp: listing.verified402 && listing.method === 'mcp-jsonrpc',
          label: listing.verified402 && listing.method === 'mcp-jsonrpc' ? 'paid x402 (MCP)' : listing.verified402 ? 'Verified 402' : null,
        },
        sponsored: listing.operatorType === 'first_party' ? false : listing.sponsored,
        attribution: discoveryAttribution(siteOrigin()),
        referral_url: listing.operatorType === 'first_party' ? null : referralUrl(listing.id),
        operator_type: listing.operatorType,
        source: listing.source,
        source_license: listing.sourceLicense,
        source_url: listing.sourceUrl,
        submitted_at: listing.submittedAt,
      })),
    });
  } catch (error) {
    console.error('Catalog error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
