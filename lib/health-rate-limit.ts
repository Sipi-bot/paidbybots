export const HEALTH_HOURLY_LIMIT = 10;

export function healthRateDecision(recent: number, limit = HEALTH_HOURLY_LIMIT): 'allow' | 'limit' {
  if (recent >= limit) return 'limit';
  return 'allow';
}
