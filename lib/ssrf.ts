/**
 * Returns true when a URL must not be fetched (SSRF protection).
 * Blocks non-HTTP protocols, localhost, link-local, and private ranges.
 */
export function isPrivateOrLocalUrl(urlString: string): boolean {
  try {
    const url = new URL(urlString);

    if (!['http:', 'https:'].includes(url.protocol)) {
      return true;
    }

    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');

    if (
      hostname === 'localhost' ||
      hostname === '0.0.0.0' ||
      hostname === '::1' ||
      hostname === '::ffff:127.0.0.1' ||
      hostname.startsWith('127.') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.localhost')
    ) {
      return true;
    }

    const ipv4Match = hostname.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (ipv4Match) {
      const a = Number(ipv4Match[1]);
      const b = Number(ipv4Match[2]);
      if (
        a === 10 ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 169 && b === 254) ||
        a === 0 ||
        a >= 224
      ) {
        return true;
      }
    }

    return false;
  } catch {
    return true;
  }
}
