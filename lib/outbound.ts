export const OUTBOUND_FIELDS = ['endpoint', 'source', 'website'] as const;

export type OutboundField = (typeof OUTBOUND_FIELDS)[number];

export function outboundField(value: string | null): OutboundField | null {
  if (value === 'endpoint' || value === 'source' || value === 'website') return value;
  return null;
}

export function outboundTarget(
  listing: { endpointUrl: string; sourceUrl: string | null; sellerWebsite: string | null },
  field: OutboundField
): string | null {
  switch (field) {
    case 'endpoint':
      return listing.endpointUrl;
    case 'source':
      return listing.sourceUrl;
    case 'website':
      return listing.sellerWebsite;
    default: {
      const neverField: never = field;
      return neverField;
    }
  }
}

export function outboundHref(listingId: string, field: OutboundField): string {
  return `/out?listing=${encodeURIComponent(listingId)}&field=${field}`;
}
