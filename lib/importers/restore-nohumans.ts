export type RestoreListing = {
  id: string;
  endpointUrl: string;
  source: string | null;
  sourceLicense: string | null;
  sourceUrl: string | null;
  additionalSources: string | null;
};

export type RestorePatch = {
  id: string;
  source: string;
  sourceLicense: string | null;
  sourceUrl: string | null;
  additionalSources: string | null;
};

function withSource(existing: string | null, extra: string): string {
  const parts = new Set(
    (existing ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
  );
  parts.add(extra);
  return [...parts].sort().join(',');
}

/**
 * A later x402 List import used to replace nohumans attribution.
 * When exactly one current x402 List row is also in the nohumans export, put
 * nohumans back as the source and keep x402 List in additionalSources.
 * When several overlap, keep the current source and record nohumans alongside it.
 */
export function planNohumansRestoration(
  listings: RestoreListing[],
  nohumans: Array<{ endpointUrl: string; sourceUrl: string; sourceLicense: string }>
): { restore: RestorePatch[]; annotate: RestorePatch[] } {
  const byUrl = new Map(nohumans.map((row) => [row.endpointUrl, row]));
  const overlaps = listings.filter((listing) => listing.source === 'x402_list' && byUrl.has(listing.endpointUrl));
  if (overlaps.length === 1) {
    const listing = overlaps[0];
    const row = byUrl.get(listing.endpointUrl);
    if (!listing || !row) return { restore: [], annotate: [] };
    return {
      restore: [
        {
          id: listing.id,
          source: 'nohumans',
          sourceLicense: row.sourceLicense,
          sourceUrl: row.sourceUrl,
          additionalSources: withSource(listing.additionalSources, 'x402_list'),
        },
      ],
      annotate: [],
    };
  }
  const annotate: RestorePatch[] = [];
  for (const listing of overlaps) {
    const next = withSource(listing.additionalSources, 'nohumans');
    if (next === (listing.additionalSources ?? '')) continue;
    annotate.push({
      id: listing.id,
      source: listing.source ?? 'x402_list',
      sourceLicense: listing.sourceLicense,
      sourceUrl: listing.sourceUrl,
      additionalSources: next,
    });
  }
  return { restore: [], annotate };
}
