import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { directoryOrderBy } from '@/lib/ranking';
import { getPublicStats, type StatsDb } from '@/lib/stats';
import { freeListingLabel, isLiveFreeListing, publicListingWhere } from '@/lib/listing-kind';

export async function GET() {
  try {
    const stats = await getPublicStats(prisma as unknown as StatsDb);
    const listings = await prisma.listing.findMany({
      where: publicListingWhere(),
      orderBy: directoryOrderBy(),
      take: 400,
      select: {
        name: true,
        endpointUrl: true,
        description: true,
        priceUsd: true,
        asset: true,
        network: true,
        operatorType: true,
        category: true,
        listingKind: true,
        checkStatus: true,
      },
    });
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://paidbybots.com';
    const lines = listings.map((listing) => {
      const operator = listing.operatorType === 'first_party' ? 'Operated by Sipiteno (us)' : 'third-party';
      const description = (listing.description || '').replace(/\s+/g, ' ').slice(0, 180);
      const price = isLiveFreeListing(listing)
        ? (freeListingLabel(listing.listingKind) || 'free')
        : `${listing.priceUsd || ''} ${listing.asset || ''}`.trim();
      return `- ${listing.name || listing.endpointUrl} | ${listing.endpointUrl} | ${price} | ${listing.network || ''} | ${listing.category || ''} | ${operator} | ${description}`;
    });
    const content = `# PaidByBots full directory

Counts match ${siteUrl}/stats: ${stats.listings.verified402} verified, ${stats.listings.firstParty} first-party, ${stats.listings.thirdParty} third-party.

Short version: ${siteUrl}/llms.txt
MCP: ${siteUrl}/mcp
Check without paying: ${siteUrl}/check
Seller health report: ${siteUrl}/health
Attribution spec: ${siteUrl}/attribution-spec (X-PaidByBots-Ref, revshare_ready false until flagged test passes)

## Public listings

${lines.join('\n')}
`;
    return new NextResponse(content, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  } catch (error) {
    console.error('llms-full.txt error:', error instanceof Error ? error.message : error);
    return new NextResponse('Error generating llms-full.txt', { status: 500 });
  }
}
