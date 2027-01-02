import { isFreeListingKind, LIVE_FREE_STATUS, publicListingWhere } from '@/lib/listing-kind';
import { newProbeQueueWhere, PROBE_CRON_INTERVAL_MINUTES, sellerSubmissionProbeQueueWhere } from '@/lib/probe-queue';
import { compareDeclaredVsLive, formatMismatchFields, type TransparencyTerms } from '@/lib/price-transparency';
import { isTestnetNetwork, type ProbeResult } from '@/lib/x402-probe';
import { HOLD_MESSAGE, HOLD_REASON_GUARD, heldFields, holdReasonForPayTo, holdStatusFor, type PayToCheckVerdict } from '@/lib/payto-guard';
import { recordPayToObservation } from '@/lib/payto-portability';
import { plainDescription } from '@/lib/plain-description';
import { isRefreshSellerListing } from '@/lib/seller-live-refresh';

export type RecheckRow = {
  id: string;
  endpointUrl: string;
  category: string | null;
  checkStatus: string | null;
  operatorType: string;
  verified402: boolean;
  lastCheckedAt: Date | null;
  listingKind?: string | null;
  method?: string | null;
  claimed?: boolean;
  description?: string | null;
  scheme?: string | null;
  // Declared listing terms, used for the price-transparency comparison.
  priceUsd?: string | null;
  asset?: string | null;
  network?: string | null;
  payTo?: string | null;
  declaredPriceUsd?: string | null;
  declaredAsset?: string | null;
  declaredNetwork?: string | null;
  declaredPayTo?: string | null;
  // PayTo portability (lib/payto-portability.ts)
  listingPayToHistory?: unknown;
  payToStableSince?: Date | null;
  payToChangeable?: string | null;
};

export type RecheckProbeResult = {
  success: boolean;
  status: string;
  message: string;
  paymentRequirements?: ProbeResult['paymentRequirements'];
  x402Version?: string;
  methodUsed?: string;
  challengeDescription?: string;
  scheme?: string;
};

export type RecheckConfig = {
  newBatch: number;
  failedBatch: number;
  verifiedBatch: number;
  timeBudgetMs: number;
  failedRetryMs: number;
  concurrency: number;
};

type RecheckDb = {
  listing: {
    findMany: (args: {
      where: Record<string, unknown>;
      orderBy: Record<string, 'asc' | 'desc'>;
      take: number;
    }) => Promise<RecheckRow[]>;
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
    updateMany?: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }>;
  };
  listingProbeHistory?: { create: (args: { data: Record<string, unknown> }) => Promise<unknown> };
};

/** Public catalog size the verified recheck cadence is sized for. */
export const VERIFIED_RECHECK_CATALOG_SIZE = 9_329;
/** Every public verified or live-free row should be probed at least this often. */
export const VERIFIED_RECHECK_TARGET_HOURS = 48;

const DEFAULTS: RecheckConfig = {
  newBatch: 100,
  failedBatch: 5,
  // 60 public rows every 15 minutes covers 9,329 rows in 39 hours, inside the 48-hour target.
  verifiedBatch: 60,
  timeBudgetMs: 52_000,
  failedRetryMs: 24 * 60 * 60 * 1000,
  concurrency: 8,
};

export type VerifiedRecheckCadence = {
  catalogSize: number;
  verifiedBatch: number;
  intervalMinutes: number;
  targetHours: number;
  runsPerTarget: number;
  capacityPerTarget: number;
  cycleRuns: number;
  maxStalenessMinutes: number;
  maxStalenessHours: number;
  coversTarget: boolean;
};

export function verifiedRecheckCadence(
  catalogSize: number,
  verifiedBatch: number,
  intervalMinutes = PROBE_CRON_INTERVAL_MINUTES,
  targetHours = VERIFIED_RECHECK_TARGET_HOURS
): VerifiedRecheckCadence {
  const safeCatalog = Number.isFinite(catalogSize) && catalogSize > 0 ? Math.floor(catalogSize) : 0;
  const safeBatch = Number.isFinite(verifiedBatch) && verifiedBatch > 0 ? Math.floor(verifiedBatch) : 1;
  const safeInterval = Number.isFinite(intervalMinutes) && intervalMinutes > 0 ? Math.floor(intervalMinutes) : 1;
  const safeTarget = Number.isFinite(targetHours) && targetHours > 0 ? targetHours : VERIFIED_RECHECK_TARGET_HOURS;
  const runsPerTarget = Math.floor((safeTarget * 60) / safeInterval);
  const capacityPerTarget = runsPerTarget * safeBatch;
  const cycleRuns = safeCatalog === 0 ? 0 : Math.ceil(safeCatalog / safeBatch);
  const maxStalenessMinutes = cycleRuns * safeInterval;
  return {
    catalogSize: safeCatalog,
    verifiedBatch: safeBatch,
    intervalMinutes: safeInterval,
    targetHours: safeTarget,
    runsPerTarget,
    capacityPerTarget,
    cycleRuns,
    maxStalenessMinutes,
    maxStalenessHours: maxStalenessMinutes / 60,
    coversTarget: capacityPerTarget >= safeCatalog && maxStalenessMinutes <= safeTarget * 60,
  };
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.floor(parsed);
}

export function recheckConfig(env: NodeJS.ProcessEnv = process.env): RecheckConfig {
  return {
    newBatch: positiveInt(env.RECHECK_NEW_BATCH, DEFAULTS.newBatch),
    failedBatch: positiveInt(env.RECHECK_FAILED_BATCH, DEFAULTS.failedBatch),
    verifiedBatch: positiveInt(env.RECHECK_VERIFIED_BATCH, DEFAULTS.verifiedBatch),
    timeBudgetMs: positiveInt(env.RECHECK_TIME_BUDGET_MS, DEFAULTS.timeBudgetMs),
    failedRetryMs: positiveInt(env.RECHECK_FAILED_RETRY_HOURS, 24) * 60 * 60 * 1000,
    concurrency: DEFAULTS.concurrency,
  };
}

export function notMcp(category: string | null): boolean {
  return category !== 'mcp';
}

function skipImportedMcp(listing: RecheckRow): boolean {
  if (isFreeListingKind(listing.listingKind)) return false;
  // Paid MCP endpoints can charge inside JSON-RPC. Keep probing x402 rows even when category is mcp.
  if (listing.listingKind === 'x402' || !listing.listingKind) return false;
  return !notMcp(listing.category);
}

export function includeInRecheck(
  listing: RecheckRow,
  kind: 'new' | 'failed' | 'verified',
  now: Date,
  failedRetryMs: number
): boolean {
  if (skipImportedMcp(listing) || listing.checkStatus === 'service_level') return false;
  if (kind === 'new') {
    return listing.checkStatus === 'not_probed';
  }
  if (kind === 'failed') {
    if (listing.checkStatus !== 'invalid' && listing.checkStatus !== 'error') return false;
    if (!listing.lastCheckedAt) return true;
    return now.getTime() - listing.lastCheckedAt.getTime() >= failedRetryMs;
  }
  if (isFreeListingKind(listing.listingKind)) return listing.checkStatus === LIVE_FREE_STATUS;
  return listing.verified402 === true;
}

async function mapPool<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>) {
  if (items.length === 0) return;
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      await worker(items[current]);
    }
  });
  await Promise.all(workers);
}

export function failedRecheckWhere(now: Date, failedRetryMs: number): Record<string, unknown> {
  return {
    checkStatus: { in: ['invalid', 'error'] },
    lastCheckedAt: { lt: new Date(now.getTime() - failedRetryMs) },
    OR: [
      { listingKind: { in: ['mcp_free', 'api_free'] } },
      { listingKind: 'x402' },
    ],
  };
}

export async function runRecheck(options: {
  db: RecheckDb;
  probe: (listing: RecheckRow) => Promise<RecheckProbeResult>;
  now?: Date;
  config?: Partial<RecheckConfig>;
  clock?: () => number;
  /** PayTo portability: re-run the payTo guard on a changed live payTo (lib/payto-portability.ts). */
  checkPayTo?: (payTo: string | null | undefined) => Promise<PayToCheckVerdict>;
  log?: (line: string) => void;
}): Promise<{ checked: number; skipped: number; results: Array<{ id: string; endpointUrl: string; status: string; verified402: boolean }> }> {
  const config = { ...recheckConfig(), ...options.config };
  const now = options.now ?? new Date();
  const clock = options.clock ?? Date.now;
  const deadline = clock() + config.timeBudgetMs;

  // Claimed verified rows get a bounded priority slice of the verified
  // batch, oldest first, so a seller dashboard date refreshes promptly
  // without starving new submissions or the general verified cycle.
  const claimedVerifiedBatch = Math.min(20, config.verifiedBatch);
  const [sellerFreshRows, failedRows, verifiedRows, claimedVerifiedRows] = await Promise.all([
    options.db.listing.findMany({
      where: sellerSubmissionProbeQueueWhere(),
      orderBy: { observedAt: 'asc' },
      take: config.newBatch,
    }),
    options.db.listing.findMany({
      where: failedRecheckWhere(now, config.failedRetryMs),
      orderBy: { lastCheckedAt: 'asc' },
      take: config.failedBatch,
    }),
    options.db.listing.findMany({
      where: publicListingWhere() as Record<string, unknown>,
      orderBy: { lastCheckedAt: 'asc' },
      take: config.verifiedBatch,
    }),
    claimedVerifiedBatch > 0
      ? options.db.listing.findMany({
          where: { ...(publicListingWhere() as Record<string, unknown>), claimed: true, operatorType: 'third_party' },
          orderBy: { lastCheckedAt: 'asc' },
          take: claimedVerifiedBatch,
        })
      : Promise.resolve([] as RecheckRow[]),
  ]);
  const sellerFresh = sellerFreshRows
    .filter((row) => includeInRecheck(row, 'new', now, config.failedRetryMs))
    .slice(0, config.newBatch);
  const importedFreshRows =
    sellerFresh.length < config.newBatch
      ? await options.db.listing.findMany({
          where: { ...newProbeQueueWhere(), operatorType: 'third_party', NOT: { source: 'seller_submission' } },
          orderBy: { observedAt: 'asc' },
          take: config.newBatch - sellerFresh.length,
        })
      : [];
  const fresh = [
    ...sellerFresh,
    ...importedFreshRows.filter((row) => includeInRecheck(row, 'new', now, config.failedRetryMs)),
  ].slice(0, config.newBatch);
  const failed = failedRows.filter((row) => includeInRecheck(row, 'failed', now, config.failedRetryMs)).slice(0, config.failedBatch);
  const verifiedSeen = new Set<string>();
  const verified = [...claimedVerifiedRows, ...verifiedRows]
    .filter((row) => {
      if (verifiedSeen.has(row.id)) return false;
      verifiedSeen.add(row.id);
      return includeInRecheck(row, 'verified', now, config.failedRetryMs);
    })
    .slice(0, config.verifiedBatch);

  const seen = new Set<string>();
  const queue: Array<{ row: RecheckRow; kind: 'new' | 'failed' | 'verified' }> = [];
  // New submissions stay first. Verified rows run before failed retries so a tight
  // time budget cannot starve the 48-hour public recheck cycle.
  for (const [kind, rows] of [['new', fresh], ['verified', verified], ['failed', failed]] as const) {
    for (const row of rows) {
      if (seen.has(row.id) || !includeInRecheck(row, kind, now, config.failedRetryMs)) continue;
      seen.add(row.id);
      queue.push({ row, kind });
    }
  }

  const results: Array<{ id: string; endpointUrl: string; status: string; verified402: boolean }> = [];
  let skipped = 0;
  await mapPool(queue, config.concurrency, async ({ row }) => {
    if (clock() >= deadline) {
      skipped += 1;
      return;
    }
    const probeResult = await options.probe(row);
    const checkedAt = new Date();
    if (isFreeListingKind(row.listingKind)) {
      await options.db.listing.update({
        where: { id: row.id },
        data: {
          lastCheckedAt: checkedAt,
          checkStatus: probeResult.success ? LIVE_FREE_STATUS : probeResult.status,
          checkMessage: probeResult.message,
          verified402: false,
        },
      });
      await options.db.listingProbeHistory?.create({ data: { listingId: row.id, checkedAt, status: probeResult.success ? LIVE_FREE_STATUS : probeResult.status, verified402: false, message: probeResult.message } }).catch(() => undefined);
      results.push({
        id: row.id,
        endpointUrl: row.endpointUrl,
        status: probeResult.success ? LIVE_FREE_STATUS : probeResult.status,
        verified402: false,
      });
      return;
    }
    const terms = probeResult.success ? probeResult.paymentRequirements : undefined;
    const mainnet = terms ? !isTestnetNetwork(terms.network) : false;

    // Hold guard: a payTo on the holdlist (or a zero/burn live payTo) must
    // never be un-held or re-published by a recheck. The probe may still run,
    // but the row keeps the held fields and stays verified402=false.
    const payToHoldReason =
      holdReasonForPayTo(row.payTo) ??
      holdReasonForPayTo(row.declaredPayTo) ??
      holdReasonForPayTo(terms?.payTo);

    // Price transparency: snapshot the declared terms once, then compare the
    // declared listing against the live 402 on every verified probe.
    const declaredTerms: TransparencyTerms | null = mainnet && terms
      ? {
          priceUsd: row.declaredPriceUsd ?? row.priceUsd ?? null,
          asset: row.declaredAsset ?? row.asset ?? null,
          network: row.declaredNetwork ?? row.network ?? null,
          payTo: row.declaredPayTo ?? row.payTo ?? null,
        }
      : null;
    const transparency = declaredTerms ? compareDeclaredVsLive(declaredTerms, terms) : null;

    // PayTo portability: observe the live payTo, keep the per-listing history
    // and re-run the payTo guard on a CHANGED address before it can go back
    // live (lib/payto-portability.ts). A static holdlist reason already holds
    // the row, so the network guard is skipped in that case.
    const payToObservation = await recordPayToObservation({
      listingId: row.id,
      currentPayTo: row.payTo,
      livePayTo: terms?.payTo,
      history: row.listingPayToHistory,
      checkPayTo: options.checkPayTo,
      staticHoldReason: payToHoldReason,
      now: checkedAt,
      log: options.log,
    });
    const portabilityData: Record<string, unknown> = {};
    if (payToObservation.historyWrite) {
      portabilityData.listingPayToHistory = payToObservation.history;
    }
    if (payToObservation.payToStableSince) {
      portabilityData.payToStableSince = payToObservation.payToStableSince;
    }

    const recheckData: Record<string, unknown> = payToHoldReason
      ? {
          // Held rows keep the exact public hold wording and stay hidden.
          lastCheckedAt: checkedAt,
          verified402: false,
          checkStatus: holdStatusFor(payToHoldReason),
          checkMessage: HOLD_MESSAGE,
          ...portabilityData,
        }
      : {
          lastCheckedAt: checkedAt,
          checkStatus: probeResult.status,
          checkMessage: probeResult.message,
          verified402: probeResult.success && mainnet,
          ...(mainnet && terms
            ? {
                priceUsd: terms.price,
                priceAtomic: terms.priceAtomic,
                asset: terms.asset,
                network: terms.network,
                payTo: terms.payTo,
                x402Version: probeResult.x402Version,
                ...(probeResult.methodUsed === 'mcp-jsonrpc' ? { method: 'mcp-jsonrpc' } : {}),
              }
            : {}),
          ...(transparency
            ? {
                declaredPriceUsd: declaredTerms?.priceUsd ?? null,
                declaredAsset: declaredTerms?.asset ?? null,
                declaredNetwork: declaredTerms?.network ?? null,
                declaredPayTo: declaredTerms?.payTo ?? null,
                priceMatchesListing: transparency.status === 'match' ? true : transparency.status === 'mismatch' ? false : null,
                priceMismatchFields: formatMismatchFields(transparency.mismatches),
              }
            : {}),
          ...portabilityData,
          // PayTo guard re-run on the changed payTo: a hold verdict keeps the
          // listing hidden; a pass (or an incomplete check, which never holds
          // alone) lets the updated payTo go back live.
          ...(payToObservation.guardHold ? heldFields(HOLD_REASON_GUARD) : {}),
        };
    const guardHeld = payToHoldReason != null || payToObservation.guardHold;
    // Fill missing metadata only, limited to the seller this refresh covers.
    // Stored schemes and non-empty descriptions are never overwritten.
    const metadata: Record<string, unknown> = {};
    if (mainnet && terms && !guardHeld && isRefreshSellerListing(row)) {
      if (probeResult.scheme && !(row.scheme && row.scheme.trim())) metadata.scheme = probeResult.scheme;
      const description = plainDescription(probeResult.challengeDescription);
      if (description && !(row.description && row.description.trim())) metadata.description = description;
    }
    if (!options.db.listing.updateMany) Object.assign(recheckData, metadata);
    await options.db.listing.update({ where: { id: row.id }, data: recheckData });
    if (options.db.listing.updateMany) {
      // Conditional writes preserve values saved while the probe was running.
      for (const field of ['description', 'scheme'] as const) {
        if (metadata[field] === undefined) continue;
        await options.db.listing.updateMany({
          where: { id: row.id, operatorType: 'third_party', [field]: row[field] ?? null },
          data: { [field]: metadata[field] },
        });
      }
    }
    const recordStatus = payToHoldReason
      ? holdStatusFor(payToHoldReason)
      : payToObservation.guardHold
        ? holdStatusFor(HOLD_REASON_GUARD)
        : probeResult.status;
    await options.db.listingProbeHistory?.create({ data: { listingId: row.id, checkedAt, status: recordStatus, verified402: !guardHeld && probeResult.success && mainnet, priceUsd: terms?.price ?? null, priceAtomic: terms?.priceAtomic ?? null, network: terms?.network ?? null, message: guardHeld ? HOLD_MESSAGE : probeResult.message } }).catch(() => undefined);
    results.push({
      id: row.id,
      endpointUrl: row.endpointUrl,
      status: recordStatus,
      verified402: !guardHeld && probeResult.success,
    });
  });

  return { checked: results.length, skipped, results };
}
