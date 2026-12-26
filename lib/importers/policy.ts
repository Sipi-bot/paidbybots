import { isPrivateOrLocalUrl } from '@/lib/ssrf';

const FORBIDDEN_PROVENANCE = ['bazaar', 'x402scan', 'agentic.market', 'cdp.coinbase'];

/**
 * True when a listing's stated provenance is CDP Bazaar / Agentic Market or x402scan.
 * Those sources are never stored, even if another directory republishes them.
 */
export function provenanceIsForbidden(source: unknown): boolean {
  const value = String(source ?? '').toLowerCase();
  return FORBIDDEN_PROVENANCE.some((marker) => value.includes(marker));
}

/**
 * True when the URL itself is a forbidden source host, or is not safe to fetch.
 */
export function urlIsForbiddenSource(urlString: string): boolean {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    return true;
  }
  if (isPrivateOrLocalUrl(urlString)) return true;
  const host = url.hostname.toLowerCase();
  if (host === 'x402scan.com' || host.endsWith('.x402scan.com')) return true;
  if (host === 'cdp.coinbase.com' || host.endsWith('.cdp.coinbase.com')) return true;
  if (host.endsWith('coinbase.com') && host.includes('agentic')) return true;
  return false;
}

export const IMPORT_USER_AGENT = 'PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)';
