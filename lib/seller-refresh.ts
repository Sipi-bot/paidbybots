import snapshot from '@/data/seller-402-refresh.json';
import { holdReasonForPayTo, isHeldCheckStatus } from '@/lib/payto-guard';
import { plainDescription } from '@/lib/plain-description';

/**
 * Seller refresh overlay (read-only).
 *
 * Some verified seller submissions were stored without a description and
 * without a scheme, so Bazaar search showed description "" and the fallback
 * scheme "erc20". The seller publishes both in every unpaid 402
 * (resource.description and accepts[].scheme). The snapshot in
 * data/seller-402-refresh.json holds those live values, captured by unpaid
 * GETs. This overlay only fills gaps at read time:
 *  - an empty description is replaced by the seller's own 402 description;
 *  - a missing scheme is replaced by the scheme the seller's 402 declares;
 *  - routes the seller publishes that are absent from the result are appended.
 * It never overwrites a non-empty description or a stored scheme, and never
 * changes payTo, network or asset of an existing row. Prices are read live
 * separately (lib/seller-live-refresh.ts).
 * Once the recheck cron has stored the same values in the database, the
 * overlay becomes a no-op for those rows.
 */

export const DESCRIPTION_LIMIT = 500;

type SnapshotAccept = {
  scheme: string;
  network: string;
  amount: string;
  asset: string;
  payTo: string;
};

type SnapshotRoute = {
  resource: string;
  type: string;
  x402Version: number;
  description: string;
  accepts: SnapshotAccept[];
  serviceName?: string | null;
};

type Snapshot = {
  fillEmptyDescription: Record<string, string>;
  schemeWhenMissing: Record<string, string>;
  addIfAbsent: SnapshotRoute[];
};

const data = snapshot as unknown as Snapshot;

export function capDescription(value: string): string {
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
  return cleaned.length > DESCRIPTION_LIMIT ? cleaned.slice(0, DESCRIPTION_LIMIT) : cleaned;
}

type OverlayListing = {
  endpointUrl: string;
  description: string | null;
  scheme?: string | null;
  operatorType?: string | null;
  verified402?: boolean | null;
  checkStatus?: string | null;
  payTo?: string | null;
  declaredPayTo?: string | null;
};

/** Fill an empty description / missing scheme from the seller's live 402 snapshot. */
export function applySellerRefresh<T extends OverlayListing>(listing: T): T {
  if (
    listing.verified402 === false ||
    (listing.operatorType != null && listing.operatorType !== 'third_party') ||
    isHeldCheckStatus(listing.checkStatus) ||
    holdReasonForPayTo(listing.payTo) ||
    holdReasonForPayTo(listing.declaredPayTo)
  ) return listing;
  let next = listing;
  const fill = data.fillEmptyDescription[listing.endpointUrl];
  if (fill && !(listing.description && listing.description.trim())) {
    next = { ...next, description: plainDescription(fill) };
  }
  const scheme = data.schemeWhenMissing[listing.endpointUrl];
  if (scheme && !(listing.scheme && listing.scheme.trim())) {
    next = { ...next, scheme };
  }
  return next;
}

export function sellerRefreshRoutes(): SnapshotRoute[] {
  return data.addIfAbsent;
}

/** Discovery item for a snapshot route, in the same shape as bazaarListingFields. */
export function sellerRefreshDiscoveryItem(route: SnapshotRoute, attribution: unknown) {
  return {
    resource: route.resource,
    type: route.type,
    x402Version: route.x402Version,
    description: plainDescription(route.description) ?? '',
    accepts: route.accepts.map((a) => ({ ...a })),
    listing_kind: 'x402',
    payable: true,
    paid_mcp: false,
    attribution,
  };
}

function matchesTerms(route: SnapshotRoute, terms: string[]): boolean {
  const haystack = [route.resource, route.description, route.serviceName ?? ''].map((s) => s.toLowerCase());
  return terms.every((term) => {
    const t = term.toLowerCase();
    return haystack.some((h) => h.includes(t));
  });
}

/**
 * Snapshot routes that match the search terms and have no database row.
 * existing(urls) must return every stored row, including hidden or held ones.
 */
export async function sellerRefreshSearchAdditions(
  query: string,
  presentResources: Iterable<string>,
  existing: (urls: string[]) => Promise<Set<string>>
): Promise<SnapshotRoute[]> {
  const terms = query.split(/\s+/).map((s) => s.trim()).filter(Boolean).slice(0, 6);
  if (terms.length === 0) return [];
  const present = new Set(presentResources);
  const candidates = data.addIfAbsent.filter((r) => !present.has(r.resource) && matchesTerms(r, terms));
  if (candidates.length === 0) return [];
  const stored = await existing(candidates.map((r) => r.resource));
  return candidates.filter((r) => !stored.has(r.resource));
}
