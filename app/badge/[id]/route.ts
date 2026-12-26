import { NextRequest, NextResponse } from 'next/server';
import { badgeDate, verifiedBadgeSvg } from '@/lib/badge';
import { prisma } from '@/lib/db';
import { domainBadgeStatus, listedOnBadgeSvg } from '@/lib/domain-badge';
import { lookupDirectoryPresence } from '@/lib/health-report';
import { parseSellerDomain } from '@/lib/health-ssrf';

function svgResponse(svg: string) {
  return new NextResponse(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (id.toLowerCase().endsWith('.svg')) {
    const parsed = parseSellerDomain(decodeURIComponent(id.slice(0, -4)));
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const presence = await lookupDirectoryPresence(prisma, parsed.domain);
    return svgResponse(listedOnBadgeSvg(domainBadgeStatus(presence.listed, presence.verified)));
  }

  const listing = await prisma.listing.findUnique({
    where: { id },
    select: { claimed: true, verified402: true, lastCheckedAt: true, claimedAt: true },
  });
  if (!listing || !listing.claimed || !listing.verified402) {
    return NextResponse.json({ error: 'No verified claim badge for this listing' }, { status: 404 });
  }
  const date = badgeDate(listing.lastCheckedAt ?? listing.claimedAt);
  const svg = date ? verifiedBadgeSvg(date) : null;
  if (!svg) return NextResponse.json({ error: 'Badge date is missing' }, { status: 404 });
  return svgResponse(svg);
}
