/**
 * Host-level claim scope.
 *
 * A well-known file or DNS TXT record proves control of a hostname, so that
 * proof covers every listing on the exact same hostname. It never covers a
 * subdomain, a parent domain, or a different host that merely contains the
 * hostname as a substring. A wallet signature proves control of a payTo
 * address, not a host, so it stays scoped to the single listing.
 */

export type HostClaimMethod = 'well_known_file' | 'dns_txt';

export const HOST_CLAIM_METHODS: HostClaimMethod[] = ['well_known_file', 'dns_txt'];

export function isHostClaimMethod(method: string | null | undefined): method is HostClaimMethod {
  return method === 'well_known_file' || method === 'dns_txt';
}

export function endpointHost(endpointUrl: string): string | null {
  try {
    const host = new URL(endpointUrl).hostname.toLowerCase().replace(/\.$/, '');
    return host || null;
  } catch {
    return null;
  }
}

export function sameEndpointHost(a: string, b: string): boolean {
  const hostA = endpointHost(a);
  return hostA !== null && hostA === endpointHost(b);
}
