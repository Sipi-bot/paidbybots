import {
  normalizePayToChangeable,
  parsePayToHistory,
  payToPortabilityPublic,
  recordPayToObservation,
  upsertPayToHistory,
} from '@/lib/payto-portability';
import {
  BURN_ADDRESS,
  checkBasePayTo,
  delegateAllowlist,
  delegateFromCode,
  HOLD_MESSAGE,
  payToHoldlist,
  ZERO_ADDRESS,
  type AfgPlantedResult,
} from '@/lib/payto-guard';
import { includeInRecheck, runRecheck, type RecheckRow } from '@/lib/recheck';
import { createFastTrackHandler, type FastTrackDeps, type ListingInsert } from '@/lib/fast-track';
import type { ProbeResult } from '@/lib/x402-probe';

const OLD = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const NEW = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const SAFE_EOA = '0x2222222222222222222222222222222222222222';
const UNKNOWN_DELEGATE = '0xd7d20e03c9793bd1b63291eea0021c8cc096a915';
const HELD_FORWARDS = payToHoldlist[0].payTo;
const FIRST_SEEN = '2026-12-01T00:00:00.000Z';

const AFG_CLEAN: AfgPlantedResult = {
  ok: true,
  planted: false,
  taken_over: { now: false },
  dead_end: null,
};

function delegatedCode(delegate: string): string {
  return `0xef0100${delegate.replace(/^0x/, '')}`;
}

/** Real guard wired against mocked network deps, like the pre-listing path does. */
function realGuardDeps(getCodeResult: string | Error) {
  return async (payTo: string | null | undefined) =>
    checkBasePayTo(payTo, {
      getCode: async () => {
        if (getCodeResult instanceof Error) throw getCodeResult;
        return getCodeResult;
      },
      afgPlanted: async () => AFG_CLEAN,
    });
}

function safeGuard(calls: string[] = []) {
  return async (payTo: string | null | undefined) => {
    calls.push(String(payTo));
    return { action: 'safe' as const, exitCode: 0 as const, detail: 'no issue reported', delegate: null };
  };
}

function row(partial: Partial<RecheckRow> & Pick<RecheckRow, 'id' | 'endpointUrl'>): RecheckRow {
  return {
    category: null,
    checkStatus: 'valid',
    operatorType: 'third_party',
    verified402: true,
    lastCheckedAt: new Date('2026-12-20T00:00:00.000Z'),
    listingKind: 'x402',
    method: 'GET',
    ...partial,
  };
}

function probeWithPayTo(payTo: string): ProbeResult {
  return {
    success: true,
    status: 'valid',
    message: 'Valid x402 v2 endpoint (GET)',
    x402Version: 'v2',
    paymentRequirements: {
      price: '0.005',
      priceAtomic: '5000',
      asset: 'USDC',
      network: 'eip155:8453',
      payTo,
    },
  };
}

type UpdateMap = Record<string, Record<string, unknown>>;

function recheckDb(listings: RecheckRow[], updates: UpdateMap) {
  return {
    listing: {
      findMany: async ({
        where,
        orderBy,
      }: {
        where: Record<string, unknown>;
        orderBy: Record<string, 'asc' | 'desc'>;
      }) => {
        if (where.source === 'seller_submission') return [];
        if (where.checkStatus === 'not_probed') return [];
        if (where.claimed === true) return [];
        if (orderBy?.lastCheckedAt === 'asc') return listings;
        return [];
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        updates[where.id] = data;
        return data;
      },
    },
  };
}

describe('payTo history storage', () => {
  it('extends lastSeenAt for a known payTo and appends a new entry on a change', () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const start: PayToHistoryEntryLike[] = [{ payTo: OLD, firstSeenAt: FIRST_SEEN, lastSeenAt: FIRST_SEEN }];
    const { history, entry } = upsertPayToHistory(start, OLD, now);
    expect(entry).toEqual({ payTo: OLD, firstSeenAt: FIRST_SEEN, lastSeenAt: now.toISOString() });
    expect(history).toHaveLength(1);

    const changed = upsertPayToHistory(history, NEW, now);
    expect(changed.history).toHaveLength(2);
    expect(changed.history[0].lastSeenAt).toBe(now.toISOString());
    // read-back proof: the new entry starts at the observation time
    expect(changed.history[1]).toEqual({ payTo: NEW, firstSeenAt: now.toISOString(), lastSeenAt: now.toISOString() });

    const invalid = upsertPayToHistory(changed.history, 'not-an-address', now);
    expect(invalid.entry).toBeNull();
    expect(invalid.history).toHaveLength(2);
  });

  it('parses stored history safely and accepts observedAt as the proof alias', () => {
    const parsed = parsePayToHistory([
      { payTo: OLD, firstSeenAt: FIRST_SEEN, lastSeenAt: FIRST_SEEN },
      { payTo: NEW, observedAt: '2026-12-26T12:00:00.000Z' },
      { payTo: 'garbage', firstSeenAt: FIRST_SEEN },
      'junk',
      null,
    ]);
    expect(parsed).toEqual([
      { payTo: OLD, firstSeenAt: FIRST_SEEN, lastSeenAt: FIRST_SEEN },
      { payTo: NEW, firstSeenAt: '2026-12-26T12:00:00.000Z', lastSeenAt: '2026-12-26T12:00:00.000Z' },
    ]);
    expect(parsePayToHistory(null)).toEqual([]);
    expect(parsePayToHistory({ nope: true })).toEqual([]);
  });
});

describe('seller INFO answer (payToChangeable)', () => {
  it('normalizes yes/no/unknown and rejects anything else', () => {
    expect(normalizePayToChangeable('yes')).toBe('yes');
    expect(normalizePayToChangeable(' YES ')).toBe('yes');
    expect(normalizePayToChangeable('true')).toBe('yes');
    expect(normalizePayToChangeable('no')).toBe('no');
    expect(normalizePayToChangeable('N')).toBe('no');
    expect(normalizePayToChangeable('unknown')).toBe('unknown');
    expect(normalizePayToChangeable('unsure')).toBe('unknown');
    expect(normalizePayToChangeable('maybe')).toBeNull();
    expect(normalizePayToChangeable('')).toBeNull();
    expect(normalizePayToChangeable(42)).toBeNull();
    expect(normalizePayToChangeable(undefined)).toBeNull();
  });

  it('is INFO only: recordPayToObservation never blocks on the stored answer', async () => {
    const result = await recordPayToObservation({
      listingId: 'lst_info',
      currentPayTo: OLD,
      livePayTo: NEW,
      history: null,
      checkPayTo: safeGuard(),
      now: new Date('2026-12-26T12:00:00.000Z'),
    });
    expect(result.changed).toBe(true);
    expect(result.guardHold).toBe(false);
  });
});

describe('recheck payTo portability', () => {
  it('records history + read-back proof on a payTo change and re-runs the guard (pass)', async () => {
    const listings = [
      row({
        id: 'lst_change',
        endpointUrl: 'https://changed.example',
        payTo: OLD,
        listingPayToHistory: [{ payTo: OLD, firstSeenAt: FIRST_SEEN, lastSeenAt: FIRST_SEEN }],
      }),
    ];
    const updates: UpdateMap = {};
    const guardCalls: string[] = [];
    const logLines: string[] = [];
    const report = await runRecheck({
      now: new Date('2026-12-26T12:00:00.000Z'),
      config: { newBatch: 0, failedBatch: 0, verifiedBatch: 5, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async () => probeWithPayTo(NEW),
      checkPayTo: safeGuard(guardCalls),
      log: (line) => logLines.push(line),
      db: recheckDb(listings, updates),
    });

    expect(report.checked).toBe(1);
    expect(guardCalls).toEqual([NEW]);
    const data = updates.lst_change;
    expect(data.payTo).toBe(NEW);
    expect(data.verified402).toBe(true);
    expect(data.checkStatus).toBe('valid');
    const history = data.listingPayToHistory as PayToHistoryEntryLike[];
    expect(history).toHaveLength(2);
    expect(history[0]).toEqual({ payTo: OLD, firstSeenAt: FIRST_SEEN, lastSeenAt: history[0].lastSeenAt });
    // read-back proof { payTo, observedAt }: firstSeenAt of the new entry
    expect(history[1].payTo).toBe(NEW);
    expect(history[1].firstSeenAt).toBe(history[1].lastSeenAt);
    // stability window restarts at the change observation
    expect(data.payToStableSince).toBeInstanceOf(Date);
    expect((data.payToStableSince as Date).toISOString()).toBe(history[1].firstSeenAt);
    // change is logged with listing id, old and new payTo and a timestamp
    expect(logLines.some((line) => line.includes('lst_change') && line.includes(OLD) && line.includes(NEW) && line.includes('guard: safe'))).toBe(true);
  });

  it('holds the listing when the changed payTo delegates to an unknown delegate (real guard)', async () => {
    const listings = [
      row({
        id: 'lst_delegate',
        endpointUrl: 'https://delegate.example',
        payTo: OLD,
        listingPayToHistory: [{ payTo: OLD, firstSeenAt: FIRST_SEEN, lastSeenAt: FIRST_SEEN }],
      }),
    ];
    const updates: UpdateMap = {};
    const report = await runRecheck({
      now: new Date('2026-12-26T12:00:00.000Z'),
      config: { newBatch: 0, failedBatch: 0, verifiedBatch: 5, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async () => probeWithPayTo(NEW),
      checkPayTo: realGuardDeps(delegatedCode(UNKNOWN_DELEGATE)),
      log: () => undefined,
      db: recheckDb(listings, updates),
    });

    expect(report.results[0]).toMatchObject({ id: 'lst_delegate', verified402: false });
    const data = updates.lst_delegate;
    expect(data.verified402).toBe(false);
    expect(data.checkStatus).toBe('held: payto_guard');
    expect(data.checkMessage).toBe(HOLD_MESSAGE);
    // the observed dangerous payTo is recorded but the row stays hidden
    expect(data.payTo).toBe(NEW);
    expect(data.payToStableSince).toBeInstanceOf(Date);
    const history = data.listingPayToHistory as PayToHistoryEntryLike[];
    expect(history).toHaveLength(2);
    expect(history[1].payTo).toBe(NEW);
  });

  it.each([ZERO_ADDRESS, BURN_ADDRESS])('holds the listing when the changed payTo is %s (static guard, no network)', async (dangerous) => {
    const listings = [
      row({
        id: 'lst_deadend',
        endpointUrl: 'https://deadend.example',
        payTo: OLD,
        listingPayToHistory: [],
      }),
    ];
    const updates: UpdateMap = {};
    await runRecheck({
      now: new Date('2026-12-26T12:00:00.000Z'),
      config: { newBatch: 0, failedBatch: 0, verifiedBatch: 5, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async () => probeWithPayTo(dangerous),
      // no checkPayTo dep: the static holdlist/zero/burn guard decides alone
      log: () => undefined,
      db: recheckDb(listings, updates),
    });

    const data = updates.lst_deadend;
    expect(data.verified402).toBe(false);
    expect(data.checkStatus).toBe('held: payTo_dead_end');
    expect(data.checkMessage).toBe(HOLD_MESSAGE);
    // proof of the dangerous observation is still recorded
    const history = data.listingPayToHistory as PayToHistoryEntryLike[];
    expect(history).toHaveLength(1);
    expect(history[0].payTo).toBe(dangerous);
    expect(history[0].firstSeenAt).toBe(history[0].lastSeenAt);
  });

  it('keeps an unchanged payTo live and does not call the guard', async () => {
    const listings = [
      row({
        id: 'lst_same',
        endpointUrl: 'https://same.example',
        payTo: NEW,
        listingPayToHistory: [{ payTo: NEW, firstSeenAt: FIRST_SEEN, lastSeenAt: FIRST_SEEN }],
      }),
    ];
    const updates: UpdateMap = {};
    const guardCalls: string[] = [];
    await runRecheck({
      now: new Date('2026-12-26T12:00:00.000Z'),
      config: { newBatch: 0, failedBatch: 0, verifiedBatch: 5, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async () => probeWithPayTo(NEW),
      checkPayTo: safeGuard(guardCalls),
      log: () => undefined,
      db: recheckDb(listings, updates),
    });

    expect(guardCalls).toEqual([]);
    const data = updates.lst_same;
    expect(data.verified402).toBe(true);
    expect(data.payToStableSince).toBeInstanceOf(Date);
    expect((data.payToStableSince as Date).toISOString()).toBe(FIRST_SEEN);
    const history = data.listingPayToHistory as PayToHistoryEntryLike[];
    expect(history).toHaveLength(1);
    expect(history[0].lastSeenAt).not.toBe(FIRST_SEEN);
  });

  it('never un-holds a pre-existing held listing', async () => {
    const held = row({
      id: 'lst_held',
      endpointUrl: 'https://held.example',
      verified402: false,
      checkStatus: 'held: payto_guard',
      payTo: HELD_FORWARDS,
    });
    expect(includeInRecheck(held, 'new', new Date(), 24 * 60 * 60 * 1000)).toBe(false);
    expect(includeInRecheck(held, 'verified', new Date(), 24 * 60 * 60 * 1000)).toBe(false);
    expect(includeInRecheck(held, 'failed', new Date(), 24 * 60 * 60 * 1000)).toBe(false);

    const updates: UpdateMap = {};
    const probed: string[] = [];
    const report = await runRecheck({
      now: new Date('2026-12-26T12:00:00.000Z'),
      config: { newBatch: 0, failedBatch: 0, verifiedBatch: 5, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async (listing) => {
        probed.push(listing.id);
        return probeWithPayTo(NEW);
      },
      checkPayTo: safeGuard(),
      log: () => undefined,
      db: recheckDb([held], updates),
    });
    expect(probed).toEqual([]);
    expect(report.checked).toBe(0);
    expect(Object.keys(updates)).toEqual([]);
  });

  it('keeps a holdlisted live payTo held even though the probe succeeds', async () => {
    const listings = [
      row({
        id: 'lst_holdlist',
        endpointUrl: 'https://holdlist.example',
        payTo: OLD,
        listingPayToHistory: [],
      }),
    ];
    const updates: UpdateMap = {};
    await runRecheck({
      now: new Date('2026-12-26T12:00:00.000Z'),
      config: { newBatch: 0, failedBatch: 0, verifiedBatch: 5, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async () => probeWithPayTo(HELD_FORWARDS),
      checkPayTo: safeGuard(),
      log: () => undefined,
      db: recheckDb(listings, updates),
    });

    const data = updates.lst_holdlist;
    expect(data.verified402).toBe(false);
    expect(data.checkStatus).toBe(`held: ${payToHoldlist[0].reason}`);
    expect(data.checkMessage).toBe(HOLD_MESSAGE);
    // the stored payTo stays as-is (the row keeps its held fields untouched)
    expect(data.payTo).toBeUndefined();
    const history = data.listingPayToHistory as PayToHistoryEntryLike[];
    expect(history).toHaveLength(1);
    expect(history[0].payTo).toBe(HELD_FORWARDS);
  });
});

describe('fast-track INFO answer', () => {
  const signature = Buffer.from(JSON.stringify({ scheme: 'exact' }), 'utf8').toString('base64');

  function ftRequest(body: Record<string, unknown>) {
    const headers = new Headers({ 'content-type': 'application/json' });
    headers.set('payment-signature', signature);
    return new Request('https://paidbybots.com/api/submit/fast-track', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  }

  function ftDeps(overrides: Partial<FastTrackDeps> = {}): FastTrackDeps & { created: ListingInsert[] } {
    const created: ListingInsert[] = [];
    return {
      created,
      findListing: async () => null,
      createListing: async (data) => {
        created.push(data);
        return { id: 'lst_1', endpointUrl: data.endpointUrl, verified402: true, sponsored: false };
      },
      updateListing: async () => {
        throw new Error('updateListing was not expected');
      },
      probe: async () => probeWithPayTo(SAFE_EOA),
      settle: async () => ({ success: true, errorReason: null, transaction: '0xabc', network: 'eip155:8453' }),
      record: async () => undefined,
      now: () => new Date('2026-12-26T12:00:00.000Z'),
      resourceUrl: 'https://paidbybots.com/api/submit/fast-track',
      ...overrides,
    };
  }

  it('stores the INFO answer and never blocks the listing', async () => {
    for (const answer of ['yes', 'no', 'unknown']) {
      const deps = ftDeps();
      const handler = createFastTrackHandler(deps);
      const response = await handler(ftRequest({ endpointUrl: 'https://api.example.com/data', payToChangeable: answer }));
      const body = (await response.json()) as { listed: boolean };
      expect(body.listed).toBe(true);
      expect(deps.created[0].payToChangeable).toBe(answer);
      // history starts at the pre-listing probe (read-back baseline)
      expect(deps.created[0].listingPayToHistory).toEqual([
        { payTo: SAFE_EOA, firstSeenAt: '2026-12-26T12:00:00.000Z', lastSeenAt: '2026-12-26T12:00:00.000Z' },
      ]);
      expect(deps.created[0].payToStableSince).toBeInstanceOf(Date);
    }
  });

  it('stores null when the answer is missing or invalid (no invented data)', async () => {
    for (const answer of [undefined, 'maybe', 123]) {
      const deps = ftDeps();
      const handler = createFastTrackHandler(deps);
      const response = await handler(ftRequest({ endpointUrl: 'https://api.example.com/data', ...(answer === undefined ? {} : { payToChangeable: answer }) }));
      const body = (await response.json()) as { listed: boolean };
      expect(body.listed).toBe(true);
      expect(deps.created[0].payToChangeable).toBeNull();
    }
  });
});

describe('public catalog disclosure', () => {
  it('exposes pay_to_changeable only when stored, plus pay_to_stable_since', () => {
    expect(payToPortabilityPublic({ payToStableSince: new Date('2026-12-26T12:00:00.000Z'), payToChangeable: 'yes' })).toEqual({
      pay_to_stable_since: '2026-12-26T12:00:00.000Z',
      pay_to_changeable: 'yes',
    });
    expect(payToPortabilityPublic({ payToStableSince: null, payToChangeable: 'no' })).toEqual({
      pay_to_stable_since: null,
      pay_to_changeable: 'no',
    });
    expect(payToPortabilityPublic({ payToStableSince: null, payToChangeable: 'unknown' })).toEqual({
      pay_to_stable_since: null,
      pay_to_changeable: 'unknown',
    });
    // nothing invented: unstored answer and unknown timestamp stay null
    expect(payToPortabilityPublic({ payToStableSince: null, payToChangeable: null })).toEqual({
      pay_to_stable_since: null,
      pay_to_changeable: null,
    });
    expect(payToPortabilityPublic({ payToStableSince: null, payToChangeable: 'maybe' })).toEqual({
      pay_to_stable_since: null,
      pay_to_changeable: null,
    });
  });

  it('accepts the delegated guard allowlist shape (regression against payto-guard)', () => {
    expect(delegateAllowlist.length).toBeGreaterThan(0);
    expect(delegateFromCode(delegatedCode(delegateAllowlist[0].address))).toBe(delegateAllowlist[0].address.toLowerCase());
  });
});

type PayToHistoryEntryLike = { payTo: string; firstSeenAt: string; lastSeenAt: string };
