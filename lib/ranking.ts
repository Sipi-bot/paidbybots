/**
 * Public directory order. First-party listings first (disclosed), then URL.
 * Sponsored shelf placement never changes ranking, verification, or score.
 */
export function directoryOrderBy() {
  return [{ operatorType: 'asc' as const }, { endpointUrl: 'asc' as const }];
}
