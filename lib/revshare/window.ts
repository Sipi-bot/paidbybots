import { DEFAULT_ATTRIBUTION_WINDOW_DAYS } from '@/lib/revshare/constants';
import { normalizeWallet } from '@/lib/revshare/wallets';

const DAY_MS = 24 * 60 * 60 * 1000;

export type AttributionWindow = {
  firstReferralAt: Date;
  windowDays?: number;
};

export function windowEnd(firstReferralAt: Date, windowDays = DEFAULT_ATTRIBUTION_WINDOW_DAYS): Date {
  return new Date(firstReferralAt.getTime() + windowDays * DAY_MS);
}

/** Inclusive of the first referred paid call and of the instant 30 days later. */
export function inAttributionWindow(
  transferAt: Date,
  firstReferralAt: Date,
  windowDays = DEFAULT_ATTRIBUTION_WINDOW_DAYS
): boolean {
  const start = firstReferralAt.getTime();
  const end = windowEnd(firstReferralAt, windowDays).getTime();
  const at = transferAt.getTime();
  return at >= start && at <= end;
}

export function inStatementPeriod(transferAt: Date, periodStart: Date, periodEnd: Date): boolean {
  const at = transferAt.getTime();
  return at >= periodStart.getTime() && at <= periodEnd.getTime();
}

export function parseUtcDayStart(day: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new Error(`Expected YYYY-MM-DD, got ${day}`);
  }
  return new Date(`${day}T00:00:00.000Z`);
}

export function parseUtcDayEnd(day: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new Error(`Expected YYYY-MM-DD, got ${day}`);
  }
  return new Date(`${day}T23:59:59.999Z`);
}

export function previousCalendarMonth(statementDate: Date): { from: string; to: string } {
  const year = statementDate.getUTCFullYear();
  const month = statementDate.getUTCMonth();
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
}

export function clipPeriodToStart(fromDay: string, partnerStart: Date): string {
  const startDay = partnerStart.toISOString().slice(0, 10);
  return fromDay < startDay ? startDay : fromDay;
}

export function exclusionSet(wallets: Array<string | null | undefined>): Set<string> {
  const set = new Set<string>();
  for (const wallet of wallets) {
    const normalized = normalizeWallet(wallet);
    if (normalized) set.add(normalized);
  }
  return set;
}

export function isExcludedWallet(wallet: string, excluded: Set<string>): boolean {
  const normalized = normalizeWallet(wallet);
  return Boolean(normalized && excluded.has(normalized));
}
