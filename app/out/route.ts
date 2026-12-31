import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { logFunnel } from '@/lib/funnel';
import { outboundField, outboundTarget } from '@/lib/outbound';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';
import { recordOutboundReferralClick } from '@/lib/revshare/measurement';
import { isTestReferral } from '@/lib/revshare/attribution';

export async function GET(request: NextRequest) {
  const listingId = request.nextUrl.searchParams.get('listing')?.trim() ?? '';
  const field = outboundField(request.nextUrl.searchParams.get('field'));
  if (!listingId || !field) {
    return NextResponse.json({ error: 'listing and field are required' }, { status: 400 });
  }
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: { endpointUrl: true, sourceUrl: true, sellerWebsite: true, verified402: true },
  });
  if (!listing || !listing.verified402) return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
  const target = outboundTarget(listing, field);
  if (!target || isPrivateOrLocalUrl(target)) {
    return NextResponse.json({ error: 'No public URL for that field' }, { status: 404 });
  }
  await logFunnel(request, 'outbound_click', '/out');
  if (field === 'endpoint') {
    await recordOutboundReferralClick(listingId, {
      channel: 'click',
      headers: request.headers,
      kind: 'click',
      isTest: isTestReferral({ search: request.nextUrl.searchParams, headers: request.headers }),
    });
  }
  return NextResponse.redirect(target, 302);
}
