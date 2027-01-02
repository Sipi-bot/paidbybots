import snapshot from '@/data/seller-402-refresh.json';
import { challengeDescription, evaluateX402Challenge, type ProbeResult } from '@/lib/x402-probe';
import { plainDescription } from '@/lib/plain-description';
import { holdReasonForPayTo, isHeldCheckStatus } from '@/lib/payto-guard';
import { compareDeclaredVsLive, formatMismatchFields } from '@/lib/price-transparency';

export const REFRESH_SELLER_PREFIX = 'https://402.com.tr/api/x402/';
export const stalePrices = (snapshot as unknown as { stalePriceAtomic: Record<string, string> }).stalePriceAtomic;

export function isRefreshSellerListing(row: { endpointUrl: string; operatorType?: string | null }): boolean {
  return row.operatorType === 'third_party' && /^https:\/\/402\.com\.tr\/api\/x402\/[a-z0-9-]+$/.test(row.endpointUrl);
}

function blank(value: string | null | undefined): boolean {
  return !(value && value.trim());
}

export function sellerHidden(row: {
  verified402?: boolean | null;
  checkStatus?: string | null;
  payTo?: string | null;
  declaredPayTo?: string | null;
}): boolean {
  return row.verified402 === false || isHeldCheckStatus(row.checkStatus) ||
    Boolean(holdReasonForPayTo(row.payTo) || holdReasonForPayTo(row.declaredPayTo));
}

/** Unpaid GET only, never cached. Returns null unless the seller responds with a valid 402. */
export async function readLiveSeller402(url: string, fetchImpl: typeof fetch = fetch): Promise<ProbeResult | null> {
  if (!isRefreshSellerListing({ endpointUrl: url, operatorType: 'third_party' })) return null;
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 402) return null;
    const text = await response.text();
    if (text.length > 1024 * 1024) return null;
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { /* header may still contain the challenge */ }
    const header = response.headers.get('payment-required') ?? undefined;
    const result = evaluateX402Challenge(body, header, 'GET').result;
    if (!result?.success || !result.paymentRequirements) return null;
    const description = challengeDescription(body, header);
    return { ...result, ...(description ? { challengeDescription: description } : {}) };
  } catch {
    return null;
  }
}

type PriceRow = {
  endpointUrl: string;
  operatorType?: string | null;
  verified402?: boolean | null;
  checkStatus?: string | null;
  priceAtomic?: string | null;
  priceUsd?: string | null;
  network?: string | null;
  asset?: string | null;
  payTo?: string | null;
  declaredPayTo?: string | null;
};

function matchingTerms(row: PriceRow, result: ProbeResult | null) {
  const terms = result?.success ? result.paymentRequirements : undefined;
  if (!terms || !/^\d+$/.test(terms.priceAtomic)) return null;
  if (
    terms.network !== row.network ||
    terms.asset !== row.asset ||
    !row.payTo ||
    terms.payTo.toLowerCase() !== row.payTo.toLowerCase()
  ) return null;
  return terms;
}

type Reader = (url: string) => Promise<ProbeResult | null>;

async function pool<T, R>(items: T[], fn: (item: T) => Promise<R>, concurrency = 10): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const i = index++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return out;
}

/**
 * Read-time price correction for rows that still hold a known stale price.
 * Replacement prices always come from the seller's live unpaid 402.
 * If the live price cannot be read, fail instead of advertising the stale price.
 */
export async function withLiveSellerPrices<T extends PriceRow>(rows: T[], read: Reader = readLiveSeller402): Promise<T[]> {
  return pool(rows, async (row) => {
    if (!isRefreshSellerListing(row) || sellerHidden(row)) return row;
    const stale = stalePrices[row.endpointUrl];
    if (!stale || row.priceAtomic !== stale) return row;
    const terms = matchingTerms(row, await read(row.endpointUrl));
    if (!terms) throw new Error(`Live seller price unavailable for ${row.endpointUrl}`);
    return { ...row, priceAtomic: terms.priceAtomic, priceUsd: terms.price };
  }, 20);
}

export type PersistRow = PriceRow & {
  id: string;
  description: string | null;
  scheme: string | null;
  declaredPriceUsd?: string | null;
  declaredAsset?: string | null;
  declaredNetwork?: string | null;
};

type PersistDb = {
  listing: {
    findMany: (args: { where: Record<string, unknown> }) => Promise<PersistRow[]>;
    updateMany: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }>;
  };
};

/** Persist live prices and missing metadata for this seller's public third-party rows. */
export async function persistSellerRefresh(db: PersistDb, read: Reader = readLiveSeller402) {
  const data = snapshot as unknown as {
    fillEmptyDescription: Record<string, string>;
    schemeWhenMissing: Record<string, string>;
  };
  const urls = Array.from(new Set([
    ...Object.keys(stalePrices),
    ...Object.keys(data.fillEmptyDescription),
    ...Object.keys(data.schemeWhenMissing),
  ]));
  const rows = await db.listing.findMany({
    where: { endpointUrl: { in: urls }, operatorType: 'third_party', verified402: true },
  });
  const pending = rows.filter((row) =>
    isRefreshSellerListing(row) &&
    !sellerHidden(row) &&
    (
      (stalePrices[row.endpointUrl] && row.priceAtomic === stalePrices[row.endpointUrl]) ||
      (data.fillEmptyDescription[row.endpointUrl] && blank(row.description)) ||
      (data.schemeWhenMissing[row.endpointUrl] && blank(row.scheme))
    )
  );
  let updated = 0;
  const failed: string[] = [];
  await pool(pending, async (row) => {
    const result = await read(row.endpointUrl);
    const terms = matchingTerms(row, result);
    if (!result || !terms) {
      failed.push(row.endpointUrl);
      return;
    }
    const guard = {
      id: row.id,
      operatorType: 'third_party',
      verified402: true,
      checkStatus: row.checkStatus ?? null,
      payTo: row.payTo ?? null,
      network: row.network ?? null,
    };
    let changed = false;
    if (stalePrices[row.endpointUrl] && row.priceAtomic === stalePrices[row.endpointUrl]) {
      const declared = {
        priceUsd: row.declaredPriceUsd ?? row.priceUsd ?? null,
        asset: row.declaredAsset ?? row.asset ?? null,
        network: row.declaredNetwork ?? row.network ?? null,
        payTo: row.declaredPayTo ?? row.payTo ?? null,
      };
      const transparency = compareDeclaredVsLive(declared, terms);
      const saved = await db.listing.updateMany({
        where: { ...guard, priceAtomic: row.priceAtomic },
        data: {
          priceAtomic: terms.priceAtomic,
          priceUsd: terms.price,
          priceMatchesListing: transparency.status === 'match' ? true : transparency.status === 'mismatch' ? false : null,
          priceMismatchFields: formatMismatchFields(transparency.mismatches),
        },
      });
      changed ||= saved.count > 0;
    }
    const description = plainDescription(result.challengeDescription);
    if (description && blank(row.description)) {
      const saved = await db.listing.updateMany({
        where: { ...guard, description: row.description },
        data: { description },
      });
      changed ||= saved.count > 0;
    }
    if (result.scheme && blank(row.scheme)) {
      const saved = await db.listing.updateMany({
        where: { ...guard, scheme: row.scheme },
        data: { scheme: result.scheme },
      });
      changed ||= saved.count > 0;
    }
    if (changed) updated++;
  });
  return { pending: pending.length, updated, failed };
}
