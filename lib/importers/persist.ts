import type { PrismaClient } from '@prisma/client';
import type { ImportRow } from '@/lib/importers/types';
import { endpointHost, isHostClaimMethod, sameEndpointHost, type HostClaimMethod } from '@/lib/host-claim';
import { HOLD_MESSAGE, heldFields, holdReasonForPayTo, holdStatusFor, isHeldCheckStatus } from '@/lib/payto-guard';

export type StoredAttribution = {
  id: string;
  endpointUrl?: string;
  claimMethod?: string | null;
  claimedAt?: Date | null;
  operatorType: string;
  claimed: boolean;
  verified402: boolean;
  source?: string | null;
  sourceLicense?: string | null;
  sourceUrl?: string | null;
  additionalSources?: string | null;
  checkStatus?: string | null;
  checkMessage?: string | null;
  name?: string | null;
  description?: string | null;
  category?: string | null;
  hasOpenapi?: boolean;
  hasWellKnownX402?: boolean;
  hasLlmsTxt?: boolean;
  method?: string | null;
  priceUsd?: string | null;
  priceAtomic?: string | null;
  asset?: string | null;
  network?: string | null;
  payTo?: string | null;
  scheme?: string | null;
  x402Version?: string | null;
};

type ListingDelegate = {
  findUnique: (args: { where: { endpointUrl: string } }) => Promise<StoredAttribution | null>;
  findMany?: (args: { where: Record<string, unknown>; take?: number }) => Promise<StoredAttribution[]>;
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
    hasLlmsTxt: row.hasLlmsTxt,
    checkStatus: row.checkStatus ?? (row.verified402 ? 'valid' : 'not_probed'),
    checkMessage: row.checkMessage ?? (row.verified402
      ? 'Marked verified by the caller'
      : 'Imported without a live 402 probe'),
    observedAt: new Date(),
  };
}


type HostClaim = { method: HostClaimMethod; claimedAt: Date | null };

/**
 * A verified host claim (well-known file or DNS TXT) already on file for
 * this exact hostname. Future ingest rows on that host inherit the claim.
 * Signature claims and first-party rows never propagate this way.
 */
async function hostClaimFor(
  db: { listing: ListingDelegate },
  row: ImportRow,
  excludeId: string | null
): Promise<HostClaim | null> {
  if (row.operatorType === 'first_party' || !db.listing.findMany) return null;
  const host = endpointHost(row.endpointUrl);
  if (!host) return null;
  const candidates = await db.listing.findMany({
    where: {
      claimed: true,
      claimMethod: { in: ['well_known_file', 'dns_txt'] },
      endpointUrl: { contains: host, mode: 'insensitive' },
    },
    take: 5000,
  });
  const match = candidates
    .filter(
      (candidate) =>
        candidate.id !== excludeId &&
        candidate.claimed &&
        isHostClaimMethod(candidate.claimMethod) &&
        typeof candidate.endpointUrl === 'string' &&
        sameEndpointHost(candidate.endpointUrl, row.endpointUrl)
    )
    .sort((a, b) => (a.claimedAt?.getTime() ?? 0) - (b.claimedAt?.getTime() ?? 0))[0];
  if (!match || !isHostClaimMethod(match.claimMethod)) return null;
  return { method: match.claimMethod, claimedAt: match.claimedAt ?? null };
}

function applyHostClaim(data: Record<string, unknown>, hostClaim: HostClaim): void {
  // Claim fields only. Price, payTo and verification stay as ingested.
  data.claimed = true;
  data.claimedAt = hostClaim.claimedAt ?? new Date();
  data.claimMethod = hostClaim.method;
  data.claimProof = null;
}

export async function upsertListing(
  db: { listing: ListingDelegate },
  row: ImportRow
): Promise<'created' | 'updated' | 'skipped'> {
  const existing = await db.listing.findUnique({ where: { endpointUrl: row.endpointUrl } });
  if (!existing) {
    const data = dataFor(row, false);
    // Hold guard: an imported row whose payTo is on the holdlist (or a
    // zero/burn address) starts held, never public.
    const createHoldReason = holdReasonForPayTo(typeof data.payTo === 'string' ? data.payTo : null);
    if (createHoldReason) Object.assign(data, heldFields(createHoldReason));
    const hostClaim = await hostClaimFor(db, row, null);
    if (hostClaim) applyHostClaim(data, hostClaim);
    await db.listing.create({ data });
    return 'created';
  }
  if (row.operatorType !== 'first_party' && existing.operatorType === 'first_party') {
    return 'skipped';
  }
  if (row.operatorType !== 'first_party' && existing.claimed) {
    // Claimed rows keep seller-set fields, price, payTo, verification and
    // attribution. Origin ingest may only OR in discovery flags that a
    // successfully fetched seller document proved true. A sparse source
    // (flag false) never clears a stored true.
    const data: Record<string, unknown> = {};
    if (row.hasOpenapi && !existing.hasOpenapi) data.hasOpenapi = true;
    if (row.hasWellKnownX402 && !existing.hasWellKnownX402) data.hasWellKnownX402 = true;
    if (row.hasLlmsTxt && !existing.hasLlmsTxt) data.hasLlmsTxt = true;
    if (Object.keys(data).length === 0) return 'skipped';
    await db.listing.update({ where: { id: existing.id }, data });
    return 'updated';
  }
  const keepVerified = existing.verified402 && !row.verified402;
  const data = dataFor(row, keepVerified);
  if (keepVerified && existing.checkStatus) {
    data.checkStatus = existing.checkStatus;
    data.checkMessage = existing.checkMessage ?? data.checkMessage;
  }
  // Never let a sparse manifest erase richer stored metadata.
  for (const key of ['name', 'description', 'category'] as const) {
    if (!data[key] && existing[key]) data[key] = existing[key];
  }
  // A bare URL-string resource carries no method or price. Keep the stored
  // terms instead of overwriting POST and price with GET and null.
  if (!row.priceUsd && !row.priceAtomic) {
    for (const key of ['method', 'priceUsd', 'priceAtomic', 'asset', 'network', 'payTo', 'scheme', 'x402Version'] as const) {
      if (existing[key]) data[key] = existing[key];
    }
  }
  // Hold guard: a row that is held (by payTo or by status) must never be
  // un-held or re-published by ingest. Un-holding is a manual decision.
  const incomingPayTo = typeof data.payTo === 'string' ? data.payTo : existing.payTo;
  const existingHoldReason = holdReasonForPayTo(existing.payTo);
  const incomingHoldReason = holdReasonForPayTo(incomingPayTo);
  if (isHeldCheckStatus(existing.checkStatus) || existingHoldReason || incomingHoldReason) {
    const reason = incomingHoldReason ?? existingHoldReason ?? 'payto_guard';
    data.verified402 = false;
    data.checkStatus = holdStatusFor(reason);
    data.checkMessage = HOLD_MESSAGE;
  }
  data.hasOpenapi = Boolean(data.hasOpenapi || existing.hasOpenapi);
  data.hasWellKnownX402 = Boolean(data.hasWellKnownX402 || existing.hasWellKnownX402);
  data.hasLlmsTxt = Boolean(data.hasLlmsTxt || existing.hasLlmsTxt);
  if (row.operatorType === 'first_party') {
    // Operator manifest is source of record for first-party rows.
    data.source = row.source;
    data.sourceLicense = row.sourceLicense;
    data.sourceUrl = row.sourceUrl;
    data.additionalSources = existing.additionalSources ?? null;
    data.claimed = true;
  } else {
    const attribution = mergeAttribution(existing, row);
    data.source = attribution.source;
    data.sourceLicense = attribution.sourceLicense;
    data.sourceUrl = attribution.sourceUrl;
    data.additionalSources = attribution.additionalSources;
  }
  if (row.operatorType !== 'first_party') {
    data.claimed = existing.claimed;
    if (!existing.claimed) {
      const hostClaim = await hostClaimFor(db, row, existing.id);
      if (hostClaim) applyHostClaim(data, hostClaim);
    }
  }
  await db.listing.update({ where: { id: existing.id }, data });
  return 'updated';
}

export function listingDb(prisma: PrismaClient): { listing: ListingDelegate } {
  return { listing: prisma.listing as unknown as ListingDelegate };
}
