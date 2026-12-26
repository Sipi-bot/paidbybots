/**
 * Bazaar discovery documents use an integer x402Version.
 * Listings store "v1" / "v2" (or an older "1.0" / "2.0" string).
 */
export function bazaarX402Version(value: string | null | undefined): number {
  if (!value) return 1;
  const trimmed = value.trim().toLowerCase();
  if (trimmed === '2' || trimmed === 'v2' || trimmed.startsWith('2.')) return 2;
  return 1;
}

export const BAZAAR_DOCUMENT_VERSION = 1;
