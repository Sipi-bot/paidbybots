import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { siteOrigin } from '@/lib/discovery-docs';
import { fastTrackWellKnownResource } from '@/lib/fast-track';
import { discoveryAttribution } from '@/lib/attribution-spec';

export async function GET() {
  try {
    // Every verified first-party route. A take of 100 dropped the rest once the list passed 100.
    const listings = await prisma.listing.findMany({
      where: {
        verified402: true,
        operatorType: 'first_party',
      },
      orderBy: { endpointUrl: 'asc' },
    });
    
    const resources = listings.map(listing => ({
      url: listing.endpointUrl,
      method: listing.method || 'GET',
      price: listing.priceUsd || '0',
      asset: listing.asset || 'USDC',
      network: listing.network || 'eip155:8453',
      payTo: listing.payTo || '',
      description: listing.description || '',
    }));
    
    resources.push(fastTrackWellKnownResource(siteOrigin()));

    return NextResponse.json({
      version: 1,
      attribution: discoveryAttribution(siteOrigin()),
      resources,
    });
  } catch (error) {
    console.error('.well-known/x402 error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
