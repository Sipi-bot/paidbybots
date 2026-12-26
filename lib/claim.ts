import { promises as dns } from 'dns';
import { getAddress, verifyMessage } from 'viem';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';

export const CLAIM_FILE_PATH = '/.well-known/paidbybots-claim.txt';
export const CLAIM_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export type ClaimAction = 'claim' | 'removal';

export type ResolveTxt = (hostname: string) => Promise<string[][]>;

export function claimMessage(endpointUrl: string, token: string, action: ClaimAction): string {
  const verb = action === 'claim' ? 'claim' : 'removal';
  return `PaidByBots ${verb}\nEndpoint: ${endpointUrl}\nToken: ${token}`;
}

export function wellKnownClaimUrl(endpointUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(endpointUrl);
  } catch {
    return null;
  }
  if (isPrivateOrLocalUrl(url.origin + '/')) {
    return null;
  }
  return `${url.origin}${CLAIM_FILE_PATH}`;
}

export function bodyHasClaimToken(body: string, token: string): boolean {
  if (!token || token.length < 16) return false;
  const lines = body.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines.some(
    (line) =>
      line === token ||
      line === `paidbybots-claim: ${token}` ||
      line === `paidbybots-claim=${token}`
  );
}

export function txtRecordsHaveToken(records: string[][], token: string): boolean {
  if (!token) return false;
  return records.some((chunks) => {
    const value = chunks.join('').trim();
    return (
      value === token ||
      value === `paidbybots-claim=${token}` ||
      value === `paidbybots-claim: ${token}`
    );
  });
}

export function dnsHostnamesForClaim(endpointUrl: string): string[] {
  const url = new URL(endpointUrl);
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || isPrivateOrLocalUrl(url.origin + '/')) {
    return [];
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
    return [];
  }
  return [`_paidbybots.${host}`, host];
}

export async function verifyWellKnownClaim(
  endpointUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; message: string }> {
  const fileUrl = wellKnownClaimUrl(endpointUrl);
  if (!fileUrl) {
    return { ok: false, message: 'Endpoint URL is missing or not allowed' };
  }

  let response: Response;
  try {
    response = await fetchImpl(fileUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)',
        Accept: 'text/plain',
      },
    });
  } catch {
    return { ok: false, message: 'Could not fetch the claim file' };
  }

  if (response.status >= 300 && response.status < 400) {
    return { ok: false, message: 'Claim file must not redirect' };
  }
  if (!response.ok) {
    return { ok: false, message: `Claim file returned HTTP ${response.status}` };
  }

  const text = await response.text();
  if (text.length > 8192) {
    return { ok: false, message: 'Claim file is too large' };
  }
  if (!bodyHasClaimToken(text, token)) {
    return { ok: false, message: 'Claim file does not contain the token' };
  }
  return { ok: true, message: 'Well-known file verified' };
}

export async function verifyDnsClaim(
  endpointUrl: string,
  token: string,
  resolveTxt: ResolveTxt = (hostname) => dns.resolveTxt(hostname)
): Promise<{ ok: boolean; message: string }> {
  let names: string[];
  try {
    names = dnsHostnamesForClaim(endpointUrl);
  } catch {
    return { ok: false, message: 'Endpoint URL is invalid' };
  }
  if (names.length === 0) {
    return { ok: false, message: 'DNS claim is not available for this host' };
  }

  for (const name of names) {
    try {
      const records = await resolveTxt(name);
      if (txtRecordsHaveToken(records, token)) {
        return { ok: true, message: `DNS TXT verified at ${name}` };
      }
    } catch {
      // Try the next name. NXDOMAIN and empty zones are normal.
    }
  }
  return { ok: false, message: 'DNS TXT record does not contain the token' };
}

export async function verifySignatureClaim(
  endpointUrl: string,
  token: string,
  signature: string,
  payTo: string | null | undefined,
  action: ClaimAction
): Promise<{ ok: boolean; message: string }> {
  if (!payTo) {
    return { ok: false, message: 'Listing has no payTo address to check' };
  }
  let expected: `0x${string}`;
  try {
    expected = getAddress(payTo);
  } catch {
    return { ok: false, message: 'Signature claims need an EVM payTo. Use the well-known file or DNS TXT proof for this listing.' };
  }
  if (!/^0x[a-fA-F0-9]+$/.test(signature)) {
    return { ok: false, message: 'Signature must be a 0x-prefixed hex string' };
  }

  const message = claimMessage(endpointUrl, token, action);
  try {
    const valid = await verifyMessage({
      address: expected,
      message,
      signature: signature as `0x${string}`,
    });
    if (!valid) {
      return { ok: false, message: 'Signature does not match the payTo address' };
    }
    return { ok: true, message: 'EIP-191 signature verified' };
  } catch {
    return { ok: false, message: 'Signature could not be verified' };
  }
}
