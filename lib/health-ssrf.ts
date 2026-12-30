import { lookup as dnsLookup } from 'node:dns/promises';
import net from 'node:net';
import { healthBudget } from '@/lib/probe-budget';
import { isPrivateIPv6, isPrivateOrLocalUrl } from '@/lib/ssrf';

export const HEALTH_FETCH_TIMEOUT_MS = 4000;
export const HEALTH_MAX_REDIRECTS = 3;
export const HEALTH_MAX_BODY_BYTES = 512 * 1024;

export type LookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

export type SafeFetchResult = {
  ok: true;
  url: string;
  status: number;
  headers: Headers;
  bodyText: string;
  latencyMs: number;
};

export type SafeFetchFailure = {
  ok: false;
  url: string;
  error: string;
  blocked?: boolean;
  latencyMs: number;
};

export type SafeFetchOutcome = SafeFetchResult | SafeFetchFailure;

export function parseSellerDomain(input: string): { ok: true; domain: string } | { ok: false; error: string } {
  const raw = input.trim().toLowerCase();
  if (!raw) return { ok: false, error: 'domain is required' };

  let hostname = raw;
  if (raw.includes('://') || raw.includes('/')) {
    try {
      const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
      hostname = url.hostname.toLowerCase();
    } catch {
      return { ok: false, error: 'domain is invalid' };
    }
  }

  hostname = hostname.replace(/\.$/, '');
  if (!hostname || hostname.length > 253) return { ok: false, error: 'domain is invalid' };
  if (hostname.includes('..') || hostname.startsWith('.') || hostname.startsWith('-')) {
    return { ok: false, error: 'domain is invalid' };
  }
  if (net.isIP(hostname)) return { ok: false, error: 'enter a domain name, not an IP address' };
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(hostname)) {
    return { ok: false, error: 'domain is invalid' };
  }
  if (isBlockedHostname(hostname)) return { ok: false, error: 'that host is not allowed' };
  return { ok: true, domain: hostname };
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.lan')
  ) {
    return true;
  }
  if (net.isIP(host)) return isBlockedIp(host);
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const value = ip.trim().toLowerCase();
  if (value.startsWith('::ffff:')) {
    const mapped = value.slice('::ffff:'.length);
    if (net.isIP(mapped) === 4) return isBlockedIp(mapped);
  }

  if (net.isIP(value) === 4) {
    const parts = value.split('.').map((part) => Number(part));
    const [a, b] = parts;
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  }

  if (net.isIP(value) === 6) {
    return isPrivateIPv6(value);
  }

  return true;
}

export async function defaultLookup(hostname: string): Promise<Array<{ address: string; family: number }>> {
  const rows = await dnsLookup(hostname, { all: true, verbatim: true });
  return rows.map((row) => ({ address: row.address, family: row.family }));
}

export async function assertPublicHttpsUrl(
  urlString: string,
  lookup: LookupFn = defaultLookup
): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    return { ok: false, error: 'URL is invalid' };
  }
  if (url.protocol !== 'https:') return { ok: false, error: 'only https URLs are fetched' };
  if (url.username || url.password) return { ok: false, error: 'URLs with credentials are not allowed' };
  if (url.port && url.port !== '443') return { ok: false, error: 'only port 443 is allowed' };

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isBlockedHostname(hostname)) return { ok: false, error: 'private or local hosts are not allowed' };

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) return { ok: false, error: 'private or local addresses are not allowed' };
    return { ok: true, url };
  }

  try {
    const records = await lookup(hostname);
    if (records.length === 0) return { ok: false, error: 'domain did not resolve' };
    if (records.some((record) => isBlockedIp(record.address))) {
      return { ok: false, error: 'domain resolves to a private or local address' };
    }
  } catch {
    return { ok: false, error: 'domain did not resolve' };
  }

  return { ok: true, url };
}

function resolveRedirect(current: URL, location: string | null): string | null {
  if (!location) return null;
  try {
    return new URL(location, current).toString();
  } catch {
    return null;
  }
}

export async function safeHttpsFetch(
  urlString: string,
  options: {
    fetchImpl?: typeof fetch;
    lookup?: LookupFn;
    timeoutMs?: number;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  } = {}
): Promise<SafeFetchOutcome> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const lookup = options.lookup ?? defaultLookup;
  const timeoutMs = options.timeoutMs ?? HEALTH_FETCH_TIMEOUT_MS;
  const started = Date.now();
  let current = urlString;

  for (let hop = 0; hop <= HEALTH_MAX_REDIRECTS; hop += 1) {
    const budget = healthBudget.getStore();
    if (budget) {
      if (budget.used >= budget.limit) {
        return { ok: false, url: current, error: 'probe request limit reached', latencyMs: Date.now() - started };
      }
      budget.used += 1;
    }
    const allowed = await assertPublicHttpsUrl(current, lookup);
    if (!allowed.ok) {
      return { ok: false, url: current, error: allowed.error, blocked: true, latencyMs: Date.now() - started };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(allowed.url.toString(), {
        method: options.method ?? 'GET',
        headers: {
          'User-Agent': 'PaidByBotsHealth/1.0 (+https://paidbybots.com/health)',
          Accept: 'application/json, text/plain, */*',
          ...(options.headers ?? {}),
        },
        body: options.body,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const next = resolveRedirect(allowed.url, response.headers.get('location'));
        if (!next) {
          return { ok: false, url: current, error: 'redirect location is missing', latencyMs: Date.now() - started };
        }
        current = next;
        continue;
      }

      const buffer = await response.arrayBuffer();
      const sliced = buffer.byteLength > HEALTH_MAX_BODY_BYTES ? buffer.slice(0, HEALTH_MAX_BODY_BYTES) : buffer;
      const bodyText = new TextDecoder('utf-8').decode(sliced);
      return {
        ok: true,
        url: allowed.url.toString(),
        status: response.status,
        headers: response.headers,
        bodyText,
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      const aborted = error instanceof Error && error.name === 'AbortError';
      return {
        ok: false,
        url: current,
        error: aborted ? `request timed out after ${timeoutMs}ms` : error instanceof Error ? error.message : 'request failed',
        latencyMs: Date.now() - started,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, url: current, error: 'too many redirects', latencyMs: Date.now() - started };
}

export function hostMatchesDomain(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase();
  return host === domain || host.endsWith(`.${domain}`);
}

/** Validate an HTTP or HTTPS probe URL, including every resolved DNS address. */
export async function resolvePublicProbeUrl(
  urlString: string,
  lookup: LookupFn = defaultLookup
): Promise<
  | { ok: true; url: URL; records: Array<{ address: string; family: number }> }
  | { ok: false; error: string; unresolved?: boolean }
> {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    return { ok: false, error: 'URL is invalid' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'only http and https URLs are fetched' };
  }
  if (url.username || url.password) return { ok: false, error: 'URLs with credentials are not allowed' };

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (isPrivateOrLocalUrl(urlString) || isBlockedHostname(hostname)) {
    return { ok: false, error: 'private or local hosts are not allowed' };
  }
  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) return { ok: false, error: 'private or local addresses are not allowed' };
    return { ok: true, url, records: [{ address: hostname, family: net.isIP(hostname) }] };
  }
  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(hostname);
  } catch {
    return { ok: false, error: 'domain did not resolve', unresolved: true };
  }
  if (records.length === 0) return { ok: false, error: 'domain did not resolve', unresolved: true };
  if (records.some((record) => isBlockedIp(record.address))) {
    return { ok: false, error: 'domain resolves to a private or local address' };
  }
  return { ok: true, url, records };
}

export function resolveProbeRedirect(current: URL, location: string | null): string | null {
  return resolveRedirect(current, location);
}
