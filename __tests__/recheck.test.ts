import {
  includeInRecheck,
  recheckConfig,
  runRecheck,
  VERIFIED_RECHECK_CATALOG_SIZE,
  VERIFIED_RECHECK_TARGET_HOURS,
  verifiedRecheckCadence,
  type RecheckRow,
} from '@/lib/recheck';
import { PROBE_CRON_INTERVAL_MINUTES } from '@/lib/probe-queue';
import { attributionFromGroups, formatUtc } from '@/lib/attribution-stats';
import { bareServiceUrl, retagX402ListServiceRoots, unverifyTestnetListings } from '@/lib/importers/retag';
import { listingOriginLine, sourceAttribution, visiblePayment } from '@/lib/source-attribution';

function row(partial: Partial<RecheckRow> & Pick<RecheckRow, 'id' | 'endpointUrl'>): RecheckRow {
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

describe('recheck selection', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  const day = 24 * 60 * 60 * 1000;

  it('probes unprobed rows including first-party manifest rows including paid MCP x402 urls and skips service roots', () => {
    expect(includeInRecheck(row({ id: '1', endpointUrl: 'https://a.example' }), 'new', now, day)).toBe(true);
    expect(includeInRecheck(row({ id: '2', endpointUrl: 'https://mcp.example', category: 'mcp' }), 'new', now, day)).toBe(true);
    expect(includeInRecheck(row({ id: '2b', endpointUrl: 'https://free-mcp.example', category: 'mcp', listingKind: 'mcp_free' }), 'new', now, day)).toBe(true);
    expect(includeInRecheck(row({ id: '3', endpointUrl: 'https://root.example', checkStatus: 'service_level' }), 'new', now, day)).toBe(false);
    expect(includeInRecheck(row({ id: '4', endpointUrl: 'https://ours.example', operatorType: 'first_party' }), 'new', now, day)).toBe(true);
  });

  it('retries failed rows only after the retry window', () => {
    const oldFailure = row({
      id: '1',
      endpointUrl: 'https://old.example',
      checkStatus: 'invalid',
      lastCheckedAt: new Date(now.getTime() - day - 1000),
    });
    const recent = row({
      id: '2',
      endpointUrl: 'https://new.example',
      checkStatus: 'error',
      lastCheckedAt: new Date(now.getTime() - 60 * 60 * 1000),
    });
    expect(includeInRecheck(oldFailure, 'failed', now, day)).toBe(true);
    expect(includeInRecheck(recent, 'failed', now, day)).toBe(false);
    expect(includeInRecheck(row({ id: '3', endpointUrl: 'https://mcp.example', category: 'mcp', checkStatus: 'invalid', lastCheckedAt: oldFailure.lastCheckedAt }), 'failed', now, day)).toBe(true);
  });
});

describe('verified recheck cadence', () => {
  it('covers the public catalog within 48 hours at the default batch and 15 minute cron', () => {
    const config = recheckConfig({ NODE_ENV: 'test' });
    const cadence = verifiedRecheckCadence(
      VERIFIED_RECHECK_CATALOG_SIZE,
      config.verifiedBatch,
      PROBE_CRON_INTERVAL_MINUTES,
      VERIFIED_RECHECK_TARGET_HOURS
    );
    expect(config.verifiedBatch).toBe(60);
    expect(config.concurrency).toBe(8);
    expect(config.timeBudgetMs).toBe(52_000);
    expect(cadence.runsPerTarget).toBe(192);
    expect(cadence.capacityPerTarget).toBe(11_520);
    expect(cadence.cycleRuns).toBe(156);
    expect(cadence.maxStalenessMinutes).toBe(2_340);
    expect(cadence.maxStalenessHours).toBe(39);
    expect(cadence.coversTarget).toBe(true);
  });

  it('shows the previous 5-row batch cannot recheck every verified row within 48 hours', () => {
    const cadence = verifiedRecheckCadence(VERIFIED_RECHECK_CATALOG_SIZE, 5, 15, 48);
    expect(cadence.capacityPerTarget).toBe(960);
    expect(cadence.maxStalenessHours).toBeGreaterThan(48);
    expect(cadence.coversTarget).toBe(false);
  });
});

describe('recheck runner', () => {
  it('rechecks the oldest public rows first and stays within the verified batch', async () => {
    const listings = [
      row({ id: 'newer', endpointUrl: 'https://newer.example', checkStatus: 'valid', verified402: true, lastCheckedAt: new Date('2026-12-20T00:00:00.000Z') }),
      row({ id: 'oldest', endpointUrl: 'https://oldest.example', checkStatus: 'valid', verified402: true, lastCheckedAt: new Date('2026-12-01T00:00:00.000Z') }),
      row({ id: 'middle', endpointUrl: 'https://middle.example', checkStatus: 'valid', verified402: true, lastCheckedAt: new Date('2026-12-10T00:00:00.000Z') }),
    ];
    const probed: string[] = [];
    const takes: number[] = [];
    const report = await runRecheck({
      now: new Date('2026-12-26T12:00:00.000Z'),
      config: { newBatch: 0, failedBatch: 0, verifiedBatch: 2, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async (listing) => {
        probed.push(listing.id);
        return {
          success: true,
          status: 'valid',
          message: 'Valid x402 v2 endpoint (GET)',
          paymentRequirements: {
            price: '0.005',
            priceAtomic: '5000',
            asset: 'USDC',
            network: 'eip155:8453',
            payTo: '0x742d35cc6634c0532925a3b844bc9e7595f0beb0',
          },
        };
      },
      db: {
        listing: {
          findMany: async ({ orderBy, take }) => {
            takes.push(take);
            if (orderBy.lastCheckedAt === 'asc') {
              return [...listings].sort((a, b) => (a.lastCheckedAt?.getTime() ?? 0) - (b.lastCheckedAt?.getTime() ?? 0)).slice(0, take);
            }
            return [];
          },
          update: async ({ data }) => data,
        },
      },
    });
    expect(takes).toContain(2);
    expect(probed).toEqual(['oldest', 'middle']);
    expect(report.checked).toBe(2);
  });

  it('marks a live 402 verified and stays within the new-row batch and time budget', async () => {
    const listings = [
      row({ id: 'a', endpointUrl: 'https://a.example' }),
      row({ id: 'b', endpointUrl: 'https://b.example' }),
      row({ id: 'c', endpointUrl: 'https://c.example' }),
      row({ id: 'mcp', endpointUrl: 'https://mcp.example', category: 'mcp' }),
      row({ id: 'base', endpointUrl: 'https://base.example', checkStatus: 'service_level' }),
      row({ id: 'old', endpointUrl: 'https://old.example', checkStatus: 'invalid', verified402: false, lastCheckedAt: new Date('2026-12-01T00:00:00.000Z') }),
    ];
    const updates: Array<Record<string, unknown>> = [];
    const probed: string[] = [];
    let clock = 0;
    const report = await runRecheck({
      now: new Date('2026-12-10T12:00:00.000Z'),
      clock: () => clock,
      config: { newBatch: 5, failedBatch: 0, verifiedBatch: 0, timeBudgetMs: 3500, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async (listing) => {
        probed.push(listing.endpointUrl);
        clock += 1000;
        return {
          success: true,
          status: 'valid',
          message: 'Valid x402 v2 endpoint (GET)',
          x402Version: 'v2',
          paymentRequirements: {
            price: '0.02',
            priceAtomic: '20000',
            asset: 'USDC',
            network: 'eip155:8453',
            payTo: '0x742d35cc6634c0532925a3b844bc9e7595f0beb0',
          },
        };
      },
      db: {
        listing: {
          findMany: async ({ take }) => listings.slice(0, take + 4),
          update: async ({ data }) => {
            updates.push(data);
            return data;
          },
        },
      },
    });
    expect(probed).toEqual(['https://a.example', 'https://b.example', 'https://c.example', 'https://mcp.example']);
    expect(probed).not.toContain('https://base.example');
    expect(report.checked).toBe(4);
    expect(updates[0]).toMatchObject({
      verified402: true,
      checkStatus: 'valid',
      priceUsd: '0.02',
      priceAtomic: '20000',
      asset: 'USDC',
      network: 'eip155:8453',
      payTo: '0x742d35cc6634c0532925a3b844bc9e7595f0beb0',
    });
    expect(updates[0]?.lastCheckedAt).toBeInstanceOf(Date);
  });

  it('probes seller submissions before imported unprobed rows', async () => {
    const seller = row({ id: 'seller', endpointUrl: 'https://seller.example' });
    const imported = row({ id: 'imported', endpointUrl: 'https://imported.example' });
    const probed: string[] = [];
    const report = await runRecheck({
      now: new Date('2026-12-27T12:00:00.000Z'),
      config: { newBatch: 1, failedBatch: 0, verifiedBatch: 0, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async (listing) => {
        probed.push(listing.id);
        return {
          success: true,
          status: 'valid',
          message: 'Valid x402 v2 endpoint (POST)',
          x402Version: 'v2',
          paymentRequirements: {
            price: '0.002',
            priceAtomic: '2000',
            asset: 'USDC',
            network: 'eip155:8453',
            payTo: '0x742d35cc6634c0532925a3b844bc9e7595f0beb0',
          },
        };
      },
      db: {
        listing: {
          findMany: async ({ where, take }) => {
            if (where.source === 'seller_submission') return [seller].slice(0, take);
            if (where.checkStatus === 'not_probed') return [imported].slice(0, take);
            return [];
          },
          update: async ({ data }) => data,
        },
      },
    });
    expect(probed).toEqual(['seller']);
    expect(report.checked).toBe(1);
  });

  it('marks a free listing live_free and never sets verified402', async () => {
    const listings = [
      row({
        id: 'free',
        endpointUrl: 'https://free.example/mcp',
        category: 'mcp',
        listingKind: 'mcp_free',
        method: 'POST',
      }),
    ];
    const updates: Array<Record<string, unknown>> = [];
    const report = await runRecheck({
      now: new Date('2026-12-10T12:00:00.000Z'),
      config: { newBatch: 5, failedBatch: 0, verifiedBatch: 0, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async () => ({
        success: true,
        status: 'live_free',
        message: 'Live free MCP server (demo)',
      }),
      db: {
        listing: {
          findMany: async () => listings,
          update: async ({ data }) => {
            updates.push(data);
            return data;
          },
        },
      },
    });
    expect(report.checked).toBe(1);
    expect(updates[0]).toMatchObject({
      verified402: false,
      checkStatus: 'live_free',
    });
    expect(report.results[0]).toMatchObject({ verified402: false, status: 'live_free' });
  });
});

describe('attribution stats', () => {
  it('counts each source and formats first and last import in UTC', () => {
    const stats = attributionFromGroups([
      {
        source: 'x402_list',
        _count: { _all: 47 },
        _min: { submittedAt: new Date('2026-12-10T01:02:03.000Z') },
        _max: { observedAt: new Date('2026-12-10T18:04:05.000Z') },
      },
      {
        source: 'nohumans',
        _count: { _all: 498 },
        _min: { submittedAt: new Date('2026-12-09T00:00:00.000Z') },
        _max: { observedAt: new Date('2026-12-10T00:00:00.000Z') },
      },
    ]);
    expect(stats.find((stat) => stat.source === 'x402_list')).toMatchObject({
      count: 47,
      firstImportedAt: '2026-12-10T01:02:03.000Z',
      lastImportedAt: '2026-12-10T18:04:05.000Z',
    });
    expect(formatUtc('2026-12-10T01:02:03.000Z')).toBe('2026-12-10 01:02:03 UTC');
    expect(stats.find((stat) => stat.source === 'mcp_registry')?.count).toBe(0);
    expect(formatUtc(null)).toBe('Not imported yet');
  });
});

describe('listing display', () => {
  it('labels an import and hides empty payment fields', () => {
    expect(listingOriginLine({
      operatorType: 'third_party',
      source: 'nohumans',
      submittedAt: new Date('2026-12-10T21:05:00.000Z'),
    })).toBe('Imported from nohumans on 2026-12-10 UTC');
    expect(listingOriginLine({
      operatorType: 'third_party',
      source: 'seller_submission',
      submittedAt: new Date('2026-12-10T21:05:00.000Z'),
    })).toBeNull();
    expect(visiblePayment({
      priceUsd: null,
      asset: 'USDC',
      network: null,
      payTo: '',
    })).toEqual({ price: null, asset: null, network: null, payTo: null, show: false });
    expect(visiblePayment({
      priceUsd: '0.02',
      asset: 'USDC',
      network: 'eip155:8453',
      payTo: '0x742d35cc6634c0532925a3b844bc9e7595f0beb0',
    }).show).toBe(true);
  });
});

describe('x402 list service roots', () => {
  it('retags bare base URLs and leaves resource paths alone', async () => {
    const updated: string[] = [];
    expect(bareServiceUrl('https://api.seller.example')).toBe(true);
    expect(bareServiceUrl('https://api.seller.example/api/osint')).toBe(false);
    const count = await retagX402ListServiceRoots({
      listing: {
        findMany: async () => [
          { id: 'base', endpointUrl: 'https://api.seller.example' },
          { id: 'path', endpointUrl: 'https://api.seller.example/api/osint' },
        ],
        updateMany: async ({ where, data }) => {
          updated.push(...where.id.in);
          expect(data).toMatchObject({ verified402: false, checkStatus: 'service_level' });
          return { count: where.id.in.length };
        },
      },
    });
    expect(count).toBe(1);
    expect(updated).toEqual(['base']);
  });

  it('clears verified402 when the stored network is a testnet', async () => {
    const updated: string[] = [];
    const count = await unverifyTestnetListings({
      listing: {
        findMany: async () => [
          { id: 'sepolia', network: 'eip155:84532' },
          { id: 'base', network: 'eip155:8453' },
        ],
        updateMany: async ({ where }) => {
          updated.push(...where.id.in);
          return { count: where.id.in.length };
        },
      },
    });
    expect(count).toBe(1);
    expect(updated).toEqual(['sepolia']);
  });
});

describe('source attribution', () => {
  it('shows a third-party source and hides first-party imports', () => {
    expect(sourceAttribution({
      operatorType: 'third_party',
      source: 'x402_list',
      sourceLicense: 'CC BY 4.0',
      sourceUrl: 'https://x402-list.com/api/v1/services/weather',
    })).toEqual({
      label: 'x402 List (CC BY 4.0)',
      href: 'https://x402-list.com/api/v1/services/weather',
    });
    expect(sourceAttribution({
      operatorType: 'first_party',
      source: 'first_party',
      sourceLicense: 'Public',
      sourceUrl: 'https://paidbybots.com',
    })).toBeNull();
  });
});

describe('claimed verified recheck priority', () => {
  it('probes oldest claimed verified rows inside the verified batch', async () => {
    const claimed = row({ id: 'claimed', endpointUrl: 'https://claimed.example', checkStatus: 'valid', verified402: true, claimed: true, lastCheckedAt: new Date('2026-12-26T00:00:00.000Z') });
    const oldest = row({ id: 'oldest', endpointUrl: 'https://oldest.example', checkStatus: 'valid', verified402: true, lastCheckedAt: new Date('2026-12-01T00:00:00.000Z') });
    const middle = row({ id: 'middle', endpointUrl: 'https://middle.example', checkStatus: 'valid', verified402: true, lastCheckedAt: new Date('2026-12-10T00:00:00.000Z') });
    const probed: string[] = [];
    const report = await runRecheck({
      now: new Date('2026-12-28T00:00:00.000Z'),
      config: { newBatch: 0, failedBatch: 0, verifiedBatch: 2, timeBudgetMs: 5000, failedRetryMs: 24 * 60 * 60 * 1000, concurrency: 1 },
      probe: async (listing) => {
        probed.push(listing.id);
        return { success: true, status: 'valid', message: 'ok', paymentRequirements: { price: '0.01', priceAtomic: '10000', asset: 'USDC', network: 'eip155:8453', payTo: '0x742d35cc6634c0532925a3b844bc9e7595f0beb0' } };
      },
      db: {
        listing: {
          findMany: async ({ where, take }) => {
            if (where.claimed === true) return [claimed].slice(0, take);
            if (where.verified402 === true) return [oldest, middle].slice(0, take);
            return [];
          },
          update: async ({ data }) => data,
        },
      },
    });
    expect(probed).toEqual(['claimed', 'oldest']);
    expect(report.checked).toBe(2);
  });
});
