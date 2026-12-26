/**
 * Public directory order. Listings operated by the directory owner (Sipiteno Ltd,
 * operatorType "first_party") are shown first, then everyone else alphabetically by
 * URL. This is disclosed on /conflict-of-interest, /terms, /about, llms.txt and
 * SKILL.md, and every first-party row carries a visible operator badge.
 * 'first_party' sorts before 'third_party' in ascending order.
 * Sponsored placement is only a sort key when the featured tier is on, and it never
 * applies to first-party rows (they are stored with sponsored=false).
 */
export function directoryOrderBy(featuredEnabled = process.env.ENABLE_FEATURED === 'true') {
  if (featuredEnabled) {
    return [{ operatorType: 'asc' as const }, { sponsored: 'desc' as const }, { endpointUrl: 'asc' as const }];
  }
  return [{ operatorType: 'asc' as const }, { endpointUrl: 'asc' as const }];
}
