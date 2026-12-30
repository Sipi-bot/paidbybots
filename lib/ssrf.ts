/**
 * Returns true when a URL must not be fetched (SSRF protection).
 * Blocks non-HTTP protocols, localhost, link-local, and private ranges.
 */
function isPrivateIPv4(a: number, b: number): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function parseIPv4(value: string): number[] | null {
  const parts = value.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return null;
  return parts.map(Number);
}

function parseIPv6(input: string): number[] | null {
  let value = input.toLowerCase().split('%')[0];
  if (!value.includes(':')) return null;
  const lastColon = value.lastIndexOf(':');
  const tail = value.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail);
    if (!v4) return null;
    value =
      value.slice(0, lastColon + 1) +
      ((v4[0] << 8) | v4[1]).toString(16) +
      ':' +
      ((v4[2] << 8) | v4[3]).toString(16);
  }
  const halves = value.split('::');
  if (halves.length > 2) return null;
  const parse = (part: string): number[] | null => {
    if (!part) return [];
    const words: number[] = [];
    for (const word of part.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(word)) return null;
      words.push(parseInt(word, 16));
    }
    return words;
  };
  const left = parse(halves[0]);
  if (!left) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const right = parse(halves[1]);
  if (!right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

/** True for non-public IPv6 addresses, including IPv4-mapped forms. */
export function isPrivateIPv6(value: string): boolean {
  const w = parseIPv6(value);
  if (!w) return true;
  const embeddedPrivate = (hi: number) => isPrivateIPv4(hi >> 8, hi & 255);
  const firstFiveZero = w[0] === 0 && w[1] === 0 && w[2] === 0 && w[3] === 0 && w[4] === 0;
  if (firstFiveZero && w[5] === 0 && w[6] === 0 && (w[7] === 0 || w[7] === 1)) return true;
  // IPv4-mapped ::ffff:0:0/96, IPv4-translated ::ffff:0:0/96 variants and IPv4-compatible ::/96.
  if (firstFiveZero && (w[5] === 0xffff || w[5] === 0)) return embeddedPrivate(w[6]);
  if (w[0] === 0 && w[1] === 0 && w[2] === 0 && w[3] === 0 && w[4] === 0xffff && w[5] === 0) {
    return embeddedPrivate(w[6]);
  }
  // NAT64 64:ff9b::/96
  if (w[0] === 0x64 && w[1] === 0xff9b && w[2] === 0 && w[3] === 0 && w[4] === 0 && w[5] === 0) {
    return embeddedPrivate(w[6]);
  }
  if (w[0] === 0x64 && w[1] === 0xff9b && w[2] === 1) return true;
  // 6to4 2002::/16 embeds an IPv4 address.
  if (w[0] === 0x2002) return embeddedPrivate(w[1]);
  if ((w[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((w[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  if ((w[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 site local
  if ((w[0] & 0xff00) === 0xff00) return true; // multicast
  return false;
}

export function isPrivateOrLocalUrl(urlString: string): boolean {
  try {
    const url = new URL(urlString);

    if (!['http:', 'https:'].includes(url.protocol)) {
      return true;
    }

    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    if (hostname.includes(':')) return isPrivateIPv6(hostname);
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
