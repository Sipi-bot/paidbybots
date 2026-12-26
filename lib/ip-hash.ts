import crypto from 'crypto';

const DEV_PEPPER = 'dev-only-not-for-production';
const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_MS = 30 * DAY_MS;

export function hashPepper(): { value: string; devFallback: boolean } {
  const configured = process.env.IP_HASH_PEPPER?.trim() ?? '';
  if (configured.length >= 16) return { value: configured, devFallback: false };
  return { value: DEV_PEPPER, devFallback: true };
}

export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function periodKey(date: Date): string {
  return String(Math.floor(date.getTime() / PERIOD_MS));
}

/** Salt changes every UTC day. It is not stored next to the hash. */
export function dailySalt(date = new Date(), pepper = hashPepper().value): string {
  return crypto.createHash('sha256').update(`${pepper}|day|${dayKey(date)}`).digest('hex');
}

/** Salt is stable for 30 days so distinct-visitor counts are not one-per-day. */
export function periodSalt(date = new Date(), pepper = hashPepper().value): string {
  return crypto.createHash('sha256').update(`${pepper}|period|${periodKey(date)}`).digest('hex');
}

export function hashWithSalt(ip: string, salt: string): string {
  const normalized = ip.trim() || 'unknown';
  return crypto.createHash('sha256').update(`${salt}|${normalized}`).digest('hex');
}

export function hashClientIp(ip: string, date = new Date()) {
  const { value, devFallback } = hashPepper();
  return {
    hashedIp: hashWithSalt(ip, dailySalt(date, value)),
    periodHash: hashWithSalt(ip, periodSalt(date, value)),
    devFallback,
  };
}
