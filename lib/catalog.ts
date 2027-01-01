/**
 * /api/catalog pages. Order is operator-owned rows first, then submittedAt
 * descending. This sort only reads submittedAt. It never writes or backdates it.
 *
 * A live unpaged catalog of 3,515 rows was about 3.1 MB (~900 bytes each).
 * The default page is 1,000 rows and the maximum is 2,000, so a page stays
 * under Vercel's 4.5 MB response limit even if a row grows to 2 KB.
 */
export const CATALOG_DEFAULT_LIMIT = 1000;
export const CATALOG_MAX_LIMIT = 2000;

export function catalogOrderBy() {
  return [{ operatorType: 'asc' as const }, { submittedAt: 'desc' as const }];
}

function boundedInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (raw === null || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min) return fallback;
  return Math.min(parsed, max);
}

export function catalogWindow(params: { get(name: string): string | null }): { limit: number; offset: number } {
  const limit = boundedInt(params.get('limit'), CATALOG_DEFAULT_LIMIT, 1, CATALOG_MAX_LIMIT);
  const offset = boundedInt(params.get('offset') ?? params.get('cursor'), 0, 0, Number.MAX_SAFE_INTEGER);
  return { limit, offset };
}

export function catalogNextOffset(offset: number, returned: number, total: number): number | null {
  const next = offset + returned;
  return next < total ? next : null;
}

/**
 * Price-transparency filter for /api/catalog and the directory.
 * "transparent"=1 keeps rows whose live 402 matches the declared listing.
 * "transparent"=0 keeps rows with a detected mismatch. Absent keeps all.
 */
export function catalogTransparencyFilter(params: { get(name: string): string | null }): boolean | null {
  const raw = params.get('transparent');
  if (raw === null || raw.trim() === '') return null;
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return null;
}

export function transparencyWhere(filter: boolean | null): Record<string, unknown> {
  if (filter === null) return {};
  if (filter === true) return { priceMatchesListing: true };
  return { OR: [{ priceMatchesListing: false }, { priceMatchesListing: null, checkStatus: { in: ['invalid', 'error'] } }] };
}
