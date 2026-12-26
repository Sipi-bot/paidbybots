export const ATTRIBUTION_SOURCES = [
  'x402_list',
  'nohumans',
  'mcp_registry',
  'origin_file',
  'open402',
  'allagents',
  'pay_skills',
] as const;

export type AttributionSource = (typeof ATTRIBUTION_SOURCES)[number];

export type SourceStat = {
  source: AttributionSource;
  count: number;
  firstImportedAt: string | null;
  lastImportedAt: string | null;
};

type GroupRow = {
  source: string | null;
  _count: { _all: number };
  _min: { submittedAt: Date | null };
  _max: { observedAt: Date | null };
};

export type AttributionDb = {
  listing: {
    groupBy: (args: {
      by: ['source'];
      _count: { _all: true };
      _min: { submittedAt: true };
      _max: { observedAt: true };
    }) => Promise<GroupRow[]>;
  };
};

export function formatUtc(iso: string | null): string {
  if (!iso) return 'Not imported yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not imported yet';
  return date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

export function attributionFromGroups(groups: GroupRow[]): SourceStat[] {
  const bySource = new Map(groups.map((group) => [group.source, group]));
  return ATTRIBUTION_SOURCES.map((source) => {
    const group = bySource.get(source);
    return {
      source,
      count: group?._count._all ?? 0,
      firstImportedAt: group?._min.submittedAt ? group._min.submittedAt.toISOString() : null,
      lastImportedAt: group?._max.observedAt ? group._max.observedAt.toISOString() : null,
    };
  });
}

export async function getAttributionStats(db: AttributionDb): Promise<SourceStat[]> {
  const groups = await db.listing.groupBy({
    by: ['source'],
    _count: { _all: true },
    _min: { submittedAt: true },
    _max: { observedAt: true },
  });
  return attributionFromGroups(groups);
}
