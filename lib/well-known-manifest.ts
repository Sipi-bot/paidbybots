import { prisma } from '@/lib/db';
import { siteOrigin } from '@/lib/discovery-docs';
import { fastTrackWellKnownResource } from '@/lib/fast-track';
import { discoveryAttribution } from '@/lib/attribution-spec';

// Agent402 and similar crawlers refuse discovery documents over 512 KB.
// /.well-known/x402 serves a compact manifest (same entries, same fields, descriptions
// shortened); the full manifest with complete descriptions stays at /.well-known/x402.json.
export const MANIFEST_LIMIT_BYTES = 512 * 1024;
export const COMPACT_DESCRIPTION_CHARS = 160;
const COMPACT_TARGET_BYTES = 440 * 1024;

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
  full_manifest?: string;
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

export function shortenDescription(text: string, max: number): string {
  if (max <= 0) return '';
  if (text.length <= max) return text;
  if (max === 1) return '\u2026';
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd() + '\u2026';
}

export function manifestBytes(doc: unknown): number {
  return Buffer.byteLength(JSON.stringify(doc));
}

export function compactWellKnownManifest(resources: WellKnownResource[], origin = siteOrigin()): WellKnownManifest {
  const build = (max: number): WellKnownManifest => ({
    version: 1,
    attribution: discoveryAttribution(origin),
    full_manifest: `${origin}/.well-known/x402.json`,
    resources: resources.map(r => ({ ...r, description: shortenDescription(r.description, max) })),
  });
  let max = COMPACT_DESCRIPTION_CHARS;
  let doc = build(max);
  while (manifestBytes(doc) > COMPACT_TARGET_BYTES && max > 0) {
    max = Math.floor(max / 2);
    doc = build(max);
  }
  return doc;
}
