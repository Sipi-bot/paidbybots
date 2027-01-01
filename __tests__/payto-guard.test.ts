import {
  applyPayToHoldlist,
  BURN_ADDRESS,
  checkBasePayTo,
  delegateAllowlist,
  delegateFromCode,
  HOLD_MESSAGE,
  holdReasonForPayTo,
  heldFields,
  holdStatusFor,
  isHeldPayTo,
  normalizePayTo,
  payToHoldlist,
  runPayToGuard,
  ZERO_ADDRESS,
  type AfgPlantedResult,
  type PayToGuardListingDb,
  type PayToHoldlistEntry,
} from '@/lib/payto-guard';
import { runRecheck, type RecheckRow } from '@/lib/recheck';
import { createFastTrackHandler, type FastTrackDeps, type ListingInsert } from '@/lib/fast-track';
import { upsertListing, type StoredAttribution } from '@/lib/importers/persist';
import type { ImportRow } from '@/lib/importers/types';
import type { ProbeResult } from '@/lib/x402-probe';

const HELD_FORWARDS = '0x57eec52d76a4a78d4562fc2564101a4bd2e3f357';
const HELD_PEPE = '0x1432f827cbda84d1242552b82baab0ce398f87fa';
const COINBASE_DELEGATE = delegateAllowlist[0].address;
const METAMASK_DELEGATE = delegateAllowlist[1].address;
const UNKNOWN_DELEGATE = '0xd7d20e03c9793bd1b63291eea0021c8cc096a915';

const AFG_CLEAN: AfgPlantedResult = {
  ok: true,
  planted: false,
  taken_over: { now: false },
  dead_end: null,
};

function delegatedCode(delegate: string): string {
  return `0xef0100${delegate.replace(/^0x/, '')}`;
}

function guardDb(listings: Array<Record<string, unknown>>): {
  listing: PayToGuardListingDb;
  updates: Array<{ where: Record<string, unknown>; data: Record<string, unknown> }>;
} {
  const updates: Array<{ where: Record<string, unknown>; data: Record<string, unknown> }> = [];
  return {
    updates,
    listing: {
      findMany: async (args) => {
        if (args.distinct) {
          const seen = new Set<string>();
          const out: Array<{ payTo: string | null }> = [];
          for (const row of listings) {
            const payTo = (row.payTo as string | null) ?? null;
            if (!payTo || seen.has(payTo)) continue;
            // Mirror the real where clause: already-held rows are not rescanned.
            if (typeof row.checkStatus === 'string' && row.checkStatus.startsWith('held:')) continue;
            seen.add(payTo);
            out.push({ payTo });
          }
          return out;
        }
        const payTo = (args.where as { payTo?: string } | undefined)?.payTo;
        if (!payTo) return [];
        return listings
          .filter((row) => row.payTo === payTo)
          .map((row) => ({ id: row.id as string, endpointUrl: row.endpointUrl as string, payTo: payTo }));
      },
      updateMany: async (args) => {
        updates.push(args);
        for (const row of listings) {
          if (row.payTo === (args.where as { payTo?: string }).payTo) Object.assign(row, args.data);
        }
        return { count: 1 };
      },
    },
  };
}

describe('payTo holdlist config', () => {
  it('holds the 10 unsafe listings found by the 2027-01-01 scan', () => {
    expect(payToHoldlist).toHaveLength(4);
    const endpoints = payToHoldlist.flatMap((entry) => entry.endpointUrls);
    expect(endpoints).toHaveLength(10);
    expect(new Set(endpoints).size).toBe(10);
    expect(payToHoldlist.map((entry) => entry.reason).sort()).toEqual([
      'payTo_dead_end',
      'payTo_dead_end',
      'payTo_forwards_funds',
      'payTo_forwards_funds',
    ]);
    const payTos = payToHoldlist.map((entry) => entry.payTo.toLowerCase());
    expect(payTos).toContain(HELD_FORWARDS);
    expect(payTos).toContain(HELD_PEPE);
    expect(payTos).toContain(ZERO_ADDRESS);
    expect(payTos).toContain(BURN_ADDRESS);
    for (const entry of payToHoldlist as PayToHoldlistEntry[]) {
      expect(entry.addedAt).toBe('2027-01-01');
      expect(entry.evidence.length).toBeGreaterThan(0);
    }
  });

  it('pre-approves only verified well-known wallet implementations as delegates', () => {
    expect(delegateAllowlist.map((entry) => entry.address.toLowerCase())).toEqual([
      COINBASE_DELEGATE,
      METAMASK_DELEGATE,
    ]);
    for (const entry of delegateAllowlist) {
      expect(entry.implementation.length).toBeGreaterThan(0);
      expect(entry.source.startsWith('https://')).toBe(true);
    }
  });
});

describe('hold fields and wording', () => {
  it('writes exactly the approved public wording', () => {
    expect(HOLD_MESSAGE).toBe('Held: payment address failed a safety check.');
    expect(heldFields('payTo_forwards_funds')).toEqual({
      verified402: false,
      checkStatus: 'held: payTo_forwards_funds',
      checkMessage: HOLD_MESSAGE,
    });
    expect(holdStatusFor('payTo_dead_end')).toBe('held: payTo_dead_end');
    expect(holdStatusFor('payto_guard')).toBe('held: payto_guard');
  });

  it('matches holdlist payTo addresses case-insensitively and rejects junk', () => {
    expect(isHeldPayTo(HELD_FORWARDS.toUpperCase())).toBe(true);
    expect(isHeldPayTo(' 0x57EEC52D76A4A78D4562FC2564101A4BD2E3F357 ')).toBe(true);
    expect(isHeldPayTo('0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2')).toBe(false);
    expect(isHeldPayTo('not-an-address')).toBe(false);
    expect(isHeldPayTo(null)).toBe(false);
    expect(normalizePayTo(ZERO_ADDRESS)).toBe(ZERO_ADDRESS);
    expect(normalizePayTo('0x123')).toBe(null);
  });

  it('treats zero and burn addresses as dead ends', () => {
    expect(holdReasonForPayTo(ZERO_ADDRESS)).toBe('payTo_dead_end');
    expect(holdReasonForPayTo(BURN_ADDRESS)).toBe('payTo_dead_end');
    expect(holdReasonForPayTo(HELD_PEPE)).toBe('payTo_forwards_funds');
    expect(holdReasonForPayTo('0x1111111111111111111111111111111111111111')).toBe(null);
  });

  it('extracts the EIP-7702 delegate from on-chain code', () => {
    expect(delegateFromCode(delegatedCode(UNKNOWN_DELEGATE))).toBe(UNKNOWN_DELEGATE);
    expect(delegateFromCode('0x')).toBe(null);
    expect(delegateFromCode('0x6080604052')).toBe(null);
  });
});

describe('checkBasePayTo', () => {
  const baseDeps = { getCode: async () => '0x', afgPlanted: async () => AFG_CLEAN };

  it('passes a normal EOA with a clean AFG answer (exit 0)', async () => {
    const verdict = await checkBasePayTo('0x1111111111111111111111111111111111111111', baseDeps);
    expect(verdict.action).toBe('safe');
    expect(verdict.exitCode).toBe(0);
  });

  it('passes an allowlisted Coinbase or MetaMask delegate (exit 0)', async () => {
    for (const delegate of [COINBASE_DELEGATE, METAMASK_DELEGATE]) {
      const verdict = await checkBasePayTo('0x2222222222222222222222222222222222222222', {
        getCode: async () => delegatedCode(delegate),
        afgPlanted: async () => AFG_CLEAN,
      });
      expect(verdict.action).toBe('safe');
      expect(verdict.exitCode).toBe(0);
      expect(verdict.delegate).toBe(delegate);
    }
  });

  it('holds a delegation to an unidentified delegate (exit 4)', async () => {
    const verdict = await checkBasePayTo('0x2222222222222222222222222222222222222222', {
      getCode: async () => delegatedCode(UNKNOWN_DELEGATE),
      afgPlanted: async () => AFG_CLEAN,
    });
    expect(verdict.action).toBe('hold');
    expect(verdict.exitCode).toBe(4);
    expect(verdict.holdReason).toBe('payto_guard');
    expect(verdict.detail).toContain(UNKNOWN_DELEGATE);
  });

  it('holds an AFG taken-over wallet (exit 3)', async () => {
    const verdict = await checkBasePayTo('0x3333333333333333333333333333333333333333', {
      getCode: async () => '0x',
      afgPlanted: async () => ({ ...AFG_CLEAN, taken_over: { now: true } }),
    });
    expect(verdict.action).toBe('hold');
    expect(verdict.exitCode).toBe(3);
    expect(verdict.holdReason).toBe('payto_guard');
  });

  it('holds a planted payee copy (exit 3)', async () => {
    const verdict = await checkBasePayTo('0x3333333333333333333333333333333333333333', {
      getCode: async () => '0x',
      afgPlanted: async () => ({ ...AFG_CLEAN, planted: true }),
    });
    expect(verdict.action).toBe('hold');
    expect(verdict.exitCode).toBe(3);
  });

  it('holds zero and burn addresses without any network call', async () => {
    for (const address of [ZERO_ADDRESS, BURN_ADDRESS]) {
      const verdict = await checkBasePayTo(address, {
        getCode: async () => {
          throw new Error('must not call eth_getCode for a dead end');
        },
      });
      expect(verdict.action).toBe('hold');
      expect(verdict.exitCode).toBe(3);
      expect(verdict.holdReason).toBe('payTo_dead_end');
    }
  });

  it('holds holdlist addresses without any network call', async () => {
    const verdict = await checkBasePayTo(HELD_PEPE, {
      getCode: async () => {
        throw new Error('must not call eth_getCode for a holdlist address');
      },
    });
    expect(verdict.action).toBe('hold');
    expect(verdict.exitCode).toBe(3);
    expect(verdict.holdReason).toBe('payTo_forwards_funds');
  });

  it('stays incomplete (exit 2) on RPC failure, a contract payTo, or AFG failure', async () => {
    const rpcFail = await checkBasePayTo('0x4444444444444444444444444444444444444444', {
      getCode: async () => {
        throw new Error('RPC down');
      },
    });
    expect(rpcFail.action).toBe('incomplete');
    expect(rpcFail.exitCode).toBe(2);

    const contract = await checkBasePayTo('0x4444444444444444444444444444444444444444', {
      getCode: async () => '0x608060405234801561001057600080fd5b50',
      afgPlanted: async () => AFG_CLEAN,
    });
    expect(contract.action).toBe('incomplete');
    expect(contract.exitCode).toBe(2);

    const afgFail = await checkBasePayTo('0x4444444444444444444444444444444444444444', {
      getCode: async () => '0x',
      afgPlanted: async () => {
        throw new Error('AFG down');
      },
    });
    expect(afgFail.action).toBe('incomplete');
    expect(afgFail.exitCode).toBe(2);
  });
});

describe('applyPayToHoldlist (deploy-time hold)', () => {
  function dbWithHoldlistRows() {
    const listings = payToHoldlist.flatMap((entry, entryIndex) =>
      entry.endpointUrls.map((endpointUrl, urlIndex) => ({
        id: `lst_${entryIndex}_${urlIndex}`,
        endpointUrl,
        payTo: entry.payTo,
        verified402: true,
        checkStatus: 'valid',
        checkMessage: 'Valid x402 v2 endpoint (GET)',
      }))
    );
    return guardDb(listings);
  }

  it('sets the held fields on every matching row and logs each id', async () => {
    const db = dbWithHoldlistRows();
    const lines: string[] = [];
    const held = await applyPayToHoldlist(db.listing, (line) => lines.push(line));
    expect(held).toHaveLength(10);
    expect(lines.filter((line) => line.includes('payTo guard: held lst_'))).toHaveLength(10);
    expect(db.updates).toHaveLength(payToHoldlist.length);
    for (const update of db.updates) {
      expect(update.data).toEqual(heldFields(update.data.checkStatus === 'held: payTo_dead_end' ? 'payTo_dead_end' : 'payTo_forwards_funds'));
    }
    expect(db.updates).toHaveLength(4);
  });

  it('is idempotent: a second run holds the same ids with the same fields', async () => {
    const db = dbWithHoldlistRows();
    const first = await applyPayToHoldlist(db.listing, () => undefined);
    const firstUpdates = db.updates.slice();
    const second = await applyPayToHoldlist(db.listing, () => undefined);
    expect(second).toEqual(first);
    expect(db.updates.slice(firstUpdates.length)).toEqual(firstUpdates);
  });
});

describe('runPayToGuard (daily guard)', () => {
  const EOA = '0x' + 'a1'.repeat(20);
  const UNKNOWN_DELEGATED = '0x' + 'b2'.repeat(20);
  const ALLOWED_DELEGATED = '0x' + 'c3'.repeat(20);
  const TAKEN_OVER = '0x' + 'd4'.repeat(20);
  const RPC_BROKEN = '0x' + 'e5'.repeat(20);

  function listings(): Array<Record<string, unknown>> {
    return [
      { id: 'l_eoa', endpointUrl: 'https://eoa.example', payTo: EOA, verified402: true, checkStatus: 'valid' },
      { id: 'l_del_a', endpointUrl: 'https://del-a.example', payTo: UNKNOWN_DELEGATED, verified402: true, checkStatus: 'valid' },
      { id: 'l_del_b', endpointUrl: 'https://del-b.example', payTo: UNKNOWN_DELEGATED, verified402: true, checkStatus: 'valid' },
      { id: 'l_allowed', endpointUrl: 'https://allowed.example', payTo: ALLOWED_DELEGATED, verified402: true, checkStatus: 'valid' },
      { id: 'l_taken', endpointUrl: 'https://taken.example', payTo: TAKEN_OVER, verified402: true, checkStatus: 'valid' },
      { id: 'l_broken', endpointUrl: 'https://broken.example', payTo: RPC_BROKEN, verified402: true, checkStatus: 'valid' },
      { id: 'l_held', endpointUrl: 'https://held.example', payTo: HELD_PEPE, verified402: false, checkStatus: 'held: payTo_forwards_funds' },
      { id: 'l_zero', endpointUrl: 'https://zero.example', payTo: ZERO_ADDRESS, verified402: true, checkStatus: 'valid' },
    ];
  }

  function guardOptions() {
    return {
      getCode: async (address: string) => {
        if (address === UNKNOWN_DELEGATED) return delegatedCode(UNKNOWN_DELEGATE);
        if (address === ALLOWED_DELEGATED) return delegatedCode(COINBASE_DELEGATE);
        if (address === RPC_BROKEN) throw new Error('RPC down');
        return '0x';
      },
      afgPlanted: async (address: string): Promise<AfgPlantedResult> => {
        if (address === TAKEN_OVER) return { ...AFG_CLEAN, taken_over: { now: true } };
        return AFG_CLEAN;
      },
      concurrency: 1,
      log: () => undefined,
    };
  }

  it('holds unknown delegations, AFG takeovers and re-pins the holdlist; passes safe payTos', async () => {
    const state = listings();
    const db = guardDb(state);
    const options = guardOptions();
    const report = await runPayToGuard(db, options);

    // l_zero is held by the holdlist re-pin before the scan, so the scan sees 5 addresses.
    expect(report.checked).toBe(5);
    expect(report.held.sort()).toEqual(['l_del_a', 'l_del_b', 'l_held', 'l_taken', 'l_zero'].sort());
    expect(report.errors).toEqual([expect.stringContaining(RPC_BROKEN)]);

    const heldUpdates = db.updates.filter((update) => update.data.checkMessage === HOLD_MESSAGE);
    for (const update of heldUpdates) {
      expect(update.data.verified402).toBe(false);
      expect(String(update.data.checkStatus)).toMatch(/^held: /);
    }
    const delRow = state.find((row) => row.id === 'l_del_a') as Record<string, unknown>;
    expect(delRow.verified402).toBe(false);
    expect(delRow.checkStatus).toBe('held: payto_guard');
    expect(delRow.checkMessage).toBe(HOLD_MESSAGE);
    const zeroRow = state.find((row) => row.id === 'l_zero') as Record<string, unknown>;
    expect(zeroRow.checkStatus).toBe('held: payTo_dead_end');
    const eoaRow = state.find((row) => row.id === 'l_eoa') as Record<string, unknown>;
    expect(eoaRow.checkStatus).toBe('valid');
    const allowedRow = state.find((row) => row.id === 'l_allowed') as Record<string, unknown>;
    expect(allowedRow.checkStatus).toBe('valid');
    // The already-held pepe row was skipped by the scan (not re-probed) and its
    // payTo was not touched again by a fresh hold.
    const heldRow = state.find((row) => row.id === 'l_held') as Record<string, unknown>;
    expect(heldRow.checkStatus).toBe('held: payTo_forwards_funds');
  });

  it('is idempotent: a second run re-pins the same holds', async () => {
    const state = listings();
    const db = guardDb(state);
    const options = guardOptions();
    const first = await runPayToGuard(db, options);
    const snapshot = JSON.stringify(state);
    const second = await runPayToGuard(db, options);
    expect(JSON.stringify(state)).toBe(snapshot);
    for (const id of first.held) {
      const row = state.find((entry) => entry.id === id) as Record<string, unknown>;
      expect(String(row.checkStatus)).toMatch(/^held: /);
      expect(row.verified402).toBe(false);
    }
    expect(second.held.length).toBeGreaterThan(0);
  });
});

function recheckRow(partial: Partial<RecheckRow> & Pick<RecheckRow, 'id' | 'endpointUrl'>): RecheckRow {
  return {
    category: null,
    checkStatus: 'not_probed',
    operatorType: 'third_party',
    verified402: false,
    lastCheckedAt: null,
    listingKind: 'x402',
    method: 'GET',
    ...partial,
  };
}

function validProbe(payTo: string): { success: true; status: string; message: string; paymentRequirements: ProbeResult['paymentRequirements'] } {
  return {
    success: true,
    status: 'valid',
    message: 'Valid x402 v2 endpoint (GET)',
    paymentRequirements: {
      price: '0.01',
      priceAtomic: '10000',
      asset: 'USDC',
      network: 'eip155:8453',
      payTo,
    },
  };
}

describe('recheck hold guard', () => {
  function recheckDb(rows: RecheckRow[], freshRows: RecheckRow[] = []) {
    const updates: Array<Record<string, unknown>> = [];
    let freshCalls = 0;
    return {
      updates,
      db: {
        listing: {
          findMany: async ({ orderBy, take }: { orderBy: Record<string, 'asc' | 'desc'>; take: number }) => {
            if (orderBy.observedAt === 'asc') {
              freshCalls += 1;
              return freshCalls === 1 ? freshRows.slice(0, take) : [];
            }
            if (orderBy.lastCheckedAt !== 'asc') return [];
            return [...rows]
              .sort((a, b) => (a.lastCheckedAt?.getTime() ?? 0) - (b.lastCheckedAt?.getTime() ?? 0))
              .slice(0, take);
          },
          update: async ({ data }: { data: Record<string, unknown> }) => {
            updates.push(data);
            return data;
          },
        },
      },
    };
  }

  const config = { newBatch: 0, failedBatch: 0, verifiedBatch: 5, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 };
  const freshConfig = { newBatch: 5, failedBatch: 0, verifiedBatch: 0, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 };

  it('does not un-hold a verified listing whose payTo is on the holdlist', async () => {
    const { db, updates } = recheckDb([
      recheckRow({
        id: 'held',
        endpointUrl: 'https://x402-cf-worker.mulberry-boar.workers.dev/v1/meme-hunter',
        checkStatus: 'valid',
        verified402: true,
        lastCheckedAt: new Date('2026-12-01T00:00:00.000Z'),
        payTo: HELD_FORWARDS,
        declaredPayTo: HELD_FORWARDS,
        priceUsd: '0.01',
        asset: 'USDC',
        network: 'eip155:8453',
      }),
    ]);
    const report = await runRecheck({ config, probe: async () => validProbe(HELD_FORWARDS), db });
    expect(report.checked).toBe(1);
    expect(updates).toHaveLength(1);
    expect(updates[0].verified402).toBe(false);
    expect(updates[0].checkStatus).toBe('held: payTo_forwards_funds');
    expect(updates[0].checkMessage).toBe(HOLD_MESSAGE);
    expect(updates[0].payTo).toBeUndefined();
    expect(report.results[0].verified402).toBe(false);
    expect(report.results[0].status).toBe('held: payTo_forwards_funds');
  });

  it('holds a fresh probe whose live 402 payTo is a dead end before it goes public', async () => {
    const { db, updates } = recheckDb([], [
      recheckRow({ id: 'fresh', endpointUrl: 'https://cleave.example/x402/gas' }),
    ]);
    const report = await runRecheck({ config: freshConfig, probe: async () => validProbe(ZERO_ADDRESS), db });
    expect(report.checked).toBe(1);
    expect(updates[0].verified402).toBe(false);
    expect(updates[0].checkStatus).toBe('held: payTo_dead_end');
    expect(updates[0].checkMessage).toBe(HOLD_MESSAGE);
    expect(report.results[0].status).toBe('held: payTo_dead_end');
  });

  it('holds a fresh probe whose live 402 payTo is on the holdlist', async () => {
    const { db, updates } = recheckDb([], [
      recheckRow({ id: 'fresh-pepe', endpointUrl: 'https://pepe.example/api/signals' }),
    ]);
    const report = await runRecheck({ config: freshConfig, probe: async () => validProbe(HELD_PEPE), db });
    expect(report.checked).toBe(1);
    expect(updates[0].verified402).toBe(false);
    expect(updates[0].checkStatus).toBe('held: payTo_forwards_funds');
    expect(updates[0].payTo).toBeUndefined();
  });

  it('still publishes a safe payTo (guard does not over-hold)', async () => {
    const { db, updates } = recheckDb([
      recheckRow({ id: 'safe', endpointUrl: 'https://safe.example', checkStatus: 'valid', verified402: true }),
    ]);
    const report = await runRecheck({ config, probe: async () => validProbe('0x' + '9f'.repeat(20)), db });
    expect(report.checked).toBe(1);
    expect(updates[0].verified402).toBe(true);
    expect(updates[0].checkStatus).toBe('valid');
    expect(updates[0].payTo).toBe('0x' + '9f'.repeat(20));
  });
});

describe('ingest hold guard (upsertListing)', () => {
  const baseRow: ImportRow = {
    endpointUrl: 'https://witan.markets/paid/knowledge',
    method: 'GET',
    name: 'WITAN Markets',
    description: null,
    category: null,
    priceUsd: '0.01',
    priceAtomic: '10000',
    asset: 'USDC',
    network: 'eip155:8453',
    payTo: ZERO_ADDRESS,
    scheme: 'exact',
    source: 'x402_list',
    sourceLicense: 'CC BY 4.0',
    sourceUrl: 'https://example.com',
    operatorType: 'third_party',
    claimed: false,
    sponsored: false,
    verified402: true,
    checkStatus: 'valid',
    hasOpenapi: false,
    hasWellKnownX402: false,
    hasLlmsTxt: false,
  };

  function persistDb(existing: Partial<Record<string, unknown>> | null) {
    const writes: Array<Record<string, unknown>> = [];
    return {
      writes,
      db: {
        listing: {
          findUnique: async () =>
            existing ? ({ id: 'lst_witan', ...existing } as unknown as StoredAttribution) : null,
          create: async ({ data }: { data: Record<string, unknown> }) => {
            writes.push(data);
            return data;
          },
          update: async ({ data }: { data: Record<string, unknown> }) => {
            writes.push(data);
            return data;
          },
        },
      },
    };
  }

  it('creates an imported row with a held payTo already held, never public', async () => {
    const { db, writes } = persistDb(null);
    await upsertListing(db, baseRow);
    expect(writes).toHaveLength(1);
    expect(writes[0].verified402).toBe(false);
    expect(writes[0].checkStatus).toBe('held: payTo_dead_end');
    expect(writes[0].checkMessage).toBe(HOLD_MESSAGE);
  });

  it('does not let ingest re-publish a held row even with a verified source row', async () => {
    const { db, writes } = persistDb({
      endpointUrl: baseRow.endpointUrl,
      operatorType: 'third_party',
      claimed: false,
      verified402: false,
      checkStatus: 'held: payTo_dead_end',
      checkMessage: HOLD_MESSAGE,
      payTo: ZERO_ADDRESS,
      source: 'x402_list',
      sourceLicense: 'CC BY 4.0',
      sourceUrl: 'https://example.com',
      additionalSources: null,
      hasOpenapi: false,
      hasWellKnownX402: false,
      hasLlmsTxt: false,
      name: 'WITAN Markets',
      description: null,
      category: null,
    });
    await upsertListing(db, baseRow);
    expect(writes).toHaveLength(1);
    expect(writes[0].verified402).toBe(false);
    expect(writes[0].checkStatus).toBe('held: payTo_dead_end');
    expect(writes[0].checkMessage).toBe(HOLD_MESSAGE);
  });
});

describe('pre-listing guard (paid fast-track submission)', () => {
  const SIGNATURE = Buffer.from(JSON.stringify({ x402Version: 2, payload: { signature: '0x1' } })).toString('base64');

  function request(body: unknown, signature = SIGNATURE) {
    return new Request('https://paidbybots.com/api/submit/fast-track', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'payment-signature': signature },
      body: JSON.stringify(body),
    });
  }

  function deps(overrides: Partial<FastTrackDeps> = {}) {
    const created: ListingInsert[] = [];
    const outcomes: string[] = [];
    return {
      created,
      outcomes,
      findListing: async () => null,
      createListing: async (data: ListingInsert) => {
        created.push(data);
        return { id: 'lst_1', endpointUrl: data.endpointUrl, verified402: true, sponsored: false };
      },
      updateListing: async () => {
        throw new Error('updateListing was not expected');
      },
      probe: async (): Promise<ProbeResult> => ({
        success: true,
        status: 'valid',
        message: 'Valid x402 v2 endpoint (POST)',
        x402Version: 'v2',
        paymentRequirements: {
          price: '0.01',
          priceAtomic: '10000',
          asset: 'USDC',
          network: 'eip155:8453',
          payTo: HELD_PEPE,
        },
      }),
      settle: async () => ({ success: true, errorReason: null, transaction: '0xabc', network: 'eip155:8453' }),
      record: async (outcome: 'listed' | 'rejected') => {
        outcomes.push(outcome);
      },
      now: () => new Date('2027-01-01T00:00:00.000Z'),
      resourceUrl: 'https://paidbybots.com/api/submit/fast-track',
      ...overrides,
    };
  }

  it('rejects a dangerous payTo before the listing goes live', async () => {
    const store = deps({
      checkPayTo: async () => ({ action: 'hold', exitCode: 3, holdReason: 'payTo_forwards_funds', detail: 'payTo address is on the payTo holdlist', delegate: null }),
    });
    const handler = createFastTrackHandler(store);
    const response = await handler(request({ endpointUrl: 'https://api.example.com/data' }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.paid).toBe(true);
    expect(body.listed).toBe(false);
    expect(body.diagnosis).toBe(HOLD_MESSAGE);
    expect(body.hold.reason).toBe('payTo_forwards_funds');
    expect(store.created).toHaveLength(0);
    expect(store.outcomes).toEqual(['rejected']);
  });

  it('lists a payTo that passes the real safety check', async () => {
    const store = deps({
      probe: async (): Promise<ProbeResult> => ({
        success: true,
        status: 'valid',
        message: 'Valid x402 v2 endpoint (POST)',
        x402Version: 'v2',
        paymentRequirements: {
          price: '0.01',
          priceAtomic: '10000',
          asset: 'USDC',
          network: 'eip155:8453',
          payTo: '0x' + '7f'.repeat(20),
        },
      }),
      checkPayTo: (payTo) =>
        checkBasePayTo(payTo, {
          getCode: async () => '0x',
          afgPlanted: async () => AFG_CLEAN,
        }),
    });
    const handler = createFastTrackHandler(store);
    const response = await handler(request({ endpointUrl: 'https://api.example.com/data' }));
    const body = await response.json();
    expect(body.listed).toBe(true);
    expect(store.created).toHaveLength(1);
    expect(store.outcomes).toEqual(['listed']);
  });

  it('holds a zero-address payTo via the real check before listing', async () => {
    const store = deps({
      probe: async (): Promise<ProbeResult> => ({
        success: true,
        status: 'valid',
        message: 'Valid x402 v2 endpoint (POST)',
        x402Version: 'v2',
        paymentRequirements: {
          price: '0.01',
          priceAtomic: '10000',
          asset: 'USDC',
          network: 'eip155:8453',
          payTo: ZERO_ADDRESS,
        },
      }),
      checkPayTo: (payTo) =>
        checkBasePayTo(payTo, {
          getCode: async () => {
            throw new Error('must not be called for zero address');
          },
        }),
    });
    const handler = createFastTrackHandler(store);
    const response = await handler(request({ endpointUrl: 'https://api.example.com/data' }));
    const body = await response.json();
    expect(body.listed).toBe(false);
    expect(body.diagnosis).toBe(HOLD_MESSAGE);
    expect(store.created).toHaveLength(0);
  });
});
