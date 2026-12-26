import type { PrismaClient } from '@prisma/client';
import type { ImportRow } from '@/lib/importers/types';

export type StoredAttribution = {
  id: string;
  operatorType: string;
  claimed: boolean;
  verified402: boolean;
  source?: string | null;
  sourceLicense?: string | null;
  sourceUrl?: string | null;
  additionalSources?: string | null;
};

type ListingDelegate = {
  findUnique: (args: { where: { endpointUrl: string } }) => Promise<StoredAttribution | null>;
  create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
  update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
};

export function isCcBy(license: string | null | undefined): boolean {
  return /cc\s*by/i.test(license ?? '');
}

function splitSources(value: string | null | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function mergeAttribution(
  existing: Pick<StoredAttribution, 'source' | 'sourceLicense' | 'sourceUrl' | 'additionalSources'>,
  incoming: { source: string; sourceLicense: string; sourceUrl: string }
): { source: string; sourceLicense: string; sourceUrl: string; additionalSources: string | null } {
  const currentSource = existing.source ?? null;
  if (!currentSource) {
    return {
      source: incoming.source,
      sourceLicense: incoming.sourceLicense,
      sourceUrl: incoming.sourceUrl,
      additionalSources: existing.additionalSources ?? null,
    };
  }
  const extras = new Set(splitSources(existing.additionalSources));
  if (incoming.source !== currentSource) extras.add(incoming.source);
  extras.delete(currentSource);
  const additionalSources = extras.size > 0 ? [...extras].sort().join(',') : null;
  const keepLicense = isCcBy(existing.sourceLicense) ? existing.sourceLicense ?? incoming.sourceLicense : incoming.sourceLicense || existing.sourceLicense || incoming.sourceLicense;
  return {
    source: currentSource,
    sourceLicense: keepLicense,
    sourceUrl: existing.sourceUrl || incoming.sourceUrl,
    additionalSources,
  };
}

function dataFor(row: ImportRow, keepVerified: boolean): Record<string, unknown> {
  return {
    endpointUrl: row.endpointUrl,
    method: row.method,
    name: row.name,
    description: row.description,
    category: row.category,
    priceUsd: row.priceUsd,
    priceAtomic: row.priceAtomic,
    asset: row.asset,
    network: row.network,
    payTo: row.payTo,
    scheme: row.scheme,
    x402Version: row.x402Version ?? undefined,
    source: row.source,
    sourceLicense: row.sourceLicense,
    sourceUrl: row.sourceUrl,
    additionalSources: null,
    operatorType: row.operatorType,
    claimed: row.claimed,
    sponsored: row.operatorType === 'first_party' ? false : row.sponsored,
    verified402: row.checkStatus === 'service_level' ? false : keepVerified || row.verified402,
    hasOpenapi: row.hasOpenapi,
    hasWellKnownX402: row.hasWellKnownX402,
    checkStatus: row.checkStatus ?? (row.verified402 ? 'valid' : 'not_probed'),
    checkMessage: row.checkMessage ?? (row.verified402
      ? 'Marked verified by the caller'
      : 'Imported without a live 402 probe'),
    observedAt: new Date(),
  };
}

export async function upsertListing(
  db: { listing: ListingDelegate },
  row: ImportRow
): Promise<'created' | 'updated' | 'skipped'> {
  const existing = await db.listing.findUnique({ where: { endpointUrl: row.endpointUrl } });
  if (!existing) {
    await db.listing.create({ data: dataFor(row, false) });
    return 'created';
  }
  if (row.operatorType !== 'first_party' && (existing.operatorType === 'first_party' || existing.claimed)) {
    return 'skipped';
  }
  const data = dataFor(row, existing.verified402 && !row.verified402);
  const attribution = mergeAttribution(existing, row);
  data.source = attribution.source;
  data.sourceLicense = attribution.sourceLicense;
  data.sourceUrl = attribution.sourceUrl;
  data.additionalSources = attribution.additionalSources;
  if (row.operatorType !== 'first_party') {
    data.claimed = existing.claimed;
  }
  await db.listing.update({ where: { id: existing.id }, data });
  return 'updated';
}

export function listingDb(prisma: PrismaClient): { listing: ListingDelegate } {
  return { listing: prisma.listing as unknown as ListingDelegate };
}
