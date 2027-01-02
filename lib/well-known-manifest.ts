import { prisma } from '@/lib/db';
import { siteOrigin } from '@/lib/discovery-docs';
import { fastTrackChallenge, fastTrackWellKnownResource } from '@/lib/fast-track';
import { discoveryAttribution } from '@/lib/attribution-spec';

// Agent402 lists only routes on the registered origin and refuses discovery documents over 512 KB.
// /.well-known/x402 lists only PaidByBots' own paid route; the full catalog with complete
// descriptions is at /.well-known/x402.json.
export const MANIFEST_LIMIT_BYTES = 512 * 1024;

export type WellKnownResource = {
  url: string;
  method: string;
  price: string;
  asset: string;
  network: string;
  payTo: string;
  description: string;
};

export type WellKnownManifest = {
  version: 1;
  attribution: ReturnType<typeof discoveryAttribution>;
  resources: WellKnownResource[];
};

export async function loadWellKnownResources(origin = siteOrigin()): Promise<WellKnownResource[]> {
  // Every verified first-party route. A take of 100 dropped the rest once the list passed 100.
  const listings = await prisma.listing.findMany({
    where: {
      verified402: true,
      operatorType: 'first_party',
    },
    orderBy: { endpointUrl: 'asc' },
  });

  const resources: WellKnownResource[] = listings.map(listing => ({
    url: listing.endpointUrl,
    method: listing.method || 'GET',
    price: listing.priceUsd || '0',
    asset: listing.asset || 'USDC',
    network: listing.network || 'eip155:8453',
    payTo: listing.payTo || '',
    description: listing.description || '',
  }));

  resources.push(fastTrackWellKnownResource(origin));
  return resources;
}

export function fullWellKnownManifest(resources: WellKnownResource[], origin = siteOrigin()): WellKnownManifest {
  return {
    version: 1,
    attribution: discoveryAttribution(origin),
    resources,
  };
}

export function ownWellKnownManifest(origin = siteOrigin()) {
  const own = fastTrackWellKnownResource(origin);
  return {
    version: 1 as const,
    x402Version: 2,
    attribution: discoveryAttribution(origin),
    // x402scan documents the optional "instructions" field for additional guidance.
    instructions: 'Full PaidByBots catalog of listed seller endpoints: ' + origin + '/.well-known/x402.json',
    resources: [{ ...own, accepts: fastTrackChallenge(own.url).accepts }],
  };
}
