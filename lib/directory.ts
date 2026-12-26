export const DIRECTORY_PAGE_SIZE = 24;

/** Page count for the public directory. There is no row cap: every verified row is reachable. */
export function directoryPageCount(total: number, pageSize = DIRECTORY_PAGE_SIZE): number {
  if (!Number.isFinite(total) || total <= 0) return 1;
  return Math.ceil(total / pageSize);
}

export function pageNumber(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  return parsed;
}

function firstQueryValue(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' ? value : '';
}

/** Homepage search. `?search=` is canonical; `?q=` is an alias for older outreach links. */
export function directorySearchQuery(params: {
  search?: string | string[];
  q?: string | string[];
}): string {
  const search = firstQueryValue(params.search).trim();
  if (search) return search;
  return firstQueryValue(params.q).trim();
}

export function categorySlug(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'uncategorized';
}

export function claimHref(endpointUrl: string): string {
  return `/claim?endpoint=${encodeURIComponent(endpointUrl)}`;
}

export function submitHref(endpointUrl: string): string {
  return `/submit?endpoint=${encodeURIComponent(endpointUrl)}`;
}
