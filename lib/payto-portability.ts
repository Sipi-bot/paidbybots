/**
 * PayTo portability for PaidByBots listings.
 *
 * Maryan-approved brief: OpenBot/Shared/openbot-fleet/briefs/20270101-pbb-payto-portability.md.
 * Speedbot binds the payout address forever and run402 traps sellers on an
 * org-default payout, so PaidByBots records whether a seller can change payTo
 * and what actually happened to the address over time:
 *
 *  - Per-listing payTo history on Listing.listingPayToHistory:
 *      [{ payTo, firstSeenAt, lastSeenAt }, ...]
 *    Every live-402 observation (recheck/probe path) refreshes lastSeenAt of
 *    the matching entry; a change to a new address appends an entry whose
 *    firstSeenAt is the read-back proof { payTo, observedAt }.
 *  - Listing.payToStableSince always equals firstSeenAt of the payTo the
 *    listing currently serves, so it resets on every observed change.
 *  - Listing.payToChangeable stores the OPTIONAL seller INFO answer to
 *    PAYTO_CHANGEABLE_QUESTION ('yes' | 'no' | 'unknown'). It never blocks a
 *    listing and is never surfaced as a warning.
 *  - On an observed payTo change the payTo guard (lib/payto-guard.ts
 *    checkBasePayTo) re-runs on the NEW address before the row can go back
 *    live: guard 'hold' keeps the row hidden with the exact hold fields;
 *    guard 'pass' or 'incomplete' (never a hold by itself) lets the listing
 *    return with the updated payTo.
 *
 * Every change is logged with listing id, old and new payTo and a timestamp.
 * Buyer data is never logged (only seller-side payment addresses).
 */
import {
  HOLD_REASON_GUARD,
  normalizePayTo,
  type PayToCheckVerdict,
} from '@/lib/payto-guard';

/** Optional pre-listing seller question. INFO only; absence is fine. */
export const PAYTO_CHANGEABLE_QUESTION = 'Can you change your payTo without re-registering?';

export type PayToChangeable = 'yes' | 'no' | 'unknown';

/** One observed payTo value for a listing. Timestamps are ISO strings. */
export type PayToHistoryEntry = {
  payTo: string;
  firstSeenAt: string;
  lastSeenAt: string;
};

function toIso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }
  return null;
}

/** Safely reads Listing.listingPayToHistory (Json?) into typed entries. */
export function parsePayToHistory(value: unknown): PayToHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: PayToHistoryEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    const payTo = normalizePayTo(typeof raw.payTo === 'string' ? raw.payTo : null);
    if (!payTo) continue;
    // observedAt is accepted as an alias of firstSeenAt (read-back proof shape).
    const firstSeenAt = toIso(raw.firstSeenAt) ?? toIso(raw.observedAt);
    if (!firstSeenAt) continue;
    entries.push({
      payTo,
      firstSeenAt,
      lastSeenAt: toIso(raw.lastSeenAt) ?? firstSeenAt,
    });
  }
  return entries;
}

/** Appends or extends the history entry for one observed payTo. */
export function upsertPayToHistory(
  history: PayToHistoryEntry[],
  payTo: string | null | undefined,
  now: Date
): { history: PayToHistoryEntry[]; entry: PayToHistoryEntry | null } {
  const value = normalizePayTo(payTo);
  if (!value) return { history, entry: null };
  const iso = now.toISOString();
  const existing = history.find((entry) => entry.payTo === value);
  if (existing) {
    existing.lastSeenAt = iso;
    return { history: history.map((entry) => ({ ...entry })), entry: { ...existing } };
  }
  const entry: PayToHistoryEntry = { payTo: value, firstSeenAt: iso, lastSeenAt: iso };
  return { history: [...history, entry], entry };
}

/** Normalizes the optional seller answer; anything else stays null (no data). */
export function normalizePayToChangeable(raw: unknown): PayToChangeable | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toLowerCase();
  if (['yes', 'y', 'true', '1'].includes(value)) return 'yes';
  if (['no', 'n', 'false', '0'].includes(value)) return 'no';
  if (['unknown', 'unsure', 'not sure', "don't know", 'dont know'].includes(value)) return 'unknown';
  return null;
}

export type PayToObservationResult = {
  /** True when the live payTo differs from the payTo the row serves. */
  changed: boolean;
  /** Updated history array (safe to persist as listingPayToHistory). */
  history: PayToHistoryEntry[];
  /** True when the history changed and should be persisted. */
  historyWrite: boolean;
  /** firstSeenAt of the payTo the row currently serves, else null. */
  payToStableSince: Date | null;
  /** Guard verdict on the NEW payTo (null when not run or unchanged). */
  guardVerdict: PayToCheckVerdict | null;
  /** True when the new payTo must keep the listing held. */
  guardHold: boolean;
};

const INCOMPLETE_VERDICT: PayToCheckVerdict = {
  action: 'incomplete',
  exitCode: 2,
  detail: 'payTo guard could not run',
  delegate: null,
};

/**
 * Records one live-402 payTo observation for a listing and decides whether a
 * changed address may go back live. When staticHoldReason is set the static
 * holdlist guard already holds the row, so the network guard is skipped.
 */
export async function recordPayToObservation(args: {
  listingId: string;
  currentPayTo: string | null | undefined;
  livePayTo: string | null | undefined;
  history: unknown;
  checkPayTo?: (payTo: string | null | undefined) => Promise<PayToCheckVerdict>;
  staticHoldReason?: string | null;
  now: Date;
  log?: (line: string) => void;
}): Promise<PayToObservationResult> {
  const log = args.log ?? console.log;
  const parsed = parsePayToHistory(args.history);
  const live = normalizePayTo(args.livePayTo);
  const current = normalizePayTo(args.currentPayTo);
  if (!live) {
    return { changed: false, history: parsed, historyWrite: false, payToStableSince: null, guardVerdict: null, guardHold: false };
  }
  const { history: after, entry } = upsertPayToHistory(parsed, live, args.now);
  const stableSince = entry ? new Date(entry.firstSeenAt) : null;
  const changed = current !== null && current !== live;
  if (!changed) {
    return { changed: false, history: after, historyWrite: true, payToStableSince: stableSince, guardVerdict: null, guardHold: false };
  }

  let verdict: PayToCheckVerdict | null = null;
  let guardHold = args.staticHoldReason != null;
  if (!args.staticHoldReason && args.checkPayTo) {
    try {
      verdict = await args.checkPayTo(live);
      guardHold = verdict.action === 'hold';
    } catch (error) {
      verdict = { ...INCOMPLETE_VERDICT, detail: `payTo guard could not run: ${error instanceof Error ? error.message : String(error)}` };
      guardHold = false;
    }
  }
  log(
    `payTo portability: listing ${args.listingId} payTo changed ${current} -> ${live} at ${args.now.toISOString()} ` +
      `(guard: ${guardHold ? 'hold' : verdict ? verdict.action : 'not-run'})`
  );
  return { changed: true, history: after, historyWrite: true, payToStableSince: stableSince, guardVerdict: verdict, guardHold };
}

/** Neutral public capability fields for /api/catalog and discovery output. */
export function payToPortabilityPublic(listing: {
  payToStableSince?: Date | string | null;
  payToChangeable?: string | null;
}): { pay_to_stable_since: string | null; pay_to_changeable: string | null } {
  const stable = toIso(listing.payToStableSince);
  const changeable = listing.payToChangeable;
  return {
    pay_to_stable_since: stable,
    pay_to_changeable:
      changeable === 'yes' || changeable === 'no' || changeable === 'unknown' ? changeable : null,
  };
}

export { HOLD_REASON_GUARD };
