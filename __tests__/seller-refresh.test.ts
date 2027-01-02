import { applySellerRefresh, capDescription, sellerRefreshRoutes, sellerRefreshSearchAdditions } from '@/lib/seller-refresh';
import { bazaarListingFields } from '@/lib/bazaar-listing';
import { challengeDescription, evaluateX402Challenge } from '@/lib/x402-probe';
import snapshot from '@/data/seller-402-refresh.json';

const snap = snapshot as unknown as {
  fillEmptyDescription: Record<string, string>;
  schemeWhenMissing: Record<string, string>;
  addIfAbsent: Array<{ resource: string; description: string; accepts: Array<{ scheme: string; payTo: string; amount: string }> }>;
};

const emptyUrl = 'https://402.com.tr/api/x402/activity-trend';

const base = {
  endpointUrl: emptyUrl,
  method: 'GET',
  description: null as string | null,
  x402Version: 'v2',
  scheme: null as string | null,
  network: 'eip155:8453',
  priceAtomic: '30000',
  asset: 'USDC',
  payTo: '0x973a31858f4d2125f48c880542da11a2796f12d6',
  listingKind: 'x402',
  checkStatus: 'valid',
  verified402: true,
};

describe('seller refresh snapshot', () => {
  it('holds 205 empty-description fills, 205 missing schemes and the 11 missing routes, all from the seller 402', () => {
    expect(Object.keys(snap.fillEmptyDescription)).toHaveLength(205);
    expect(Object.keys(snap.schemeWhenMissing)).toHaveLength(205);
    expect(snap.addIfAbsent.map((r) => r.resource.split('/').pop()).sort()).toEqual(
      [
        'incentive-check',
        'prompt-injection-check',
        'rh-safe-swap',
        'rh-token-verdict',
        'safe-earn',
        'scroll-token-verdict',
        'sol-stablecoin-accept-check',
        'sol-wallet-audit',
        'stable-swap',
        'stock-liquidity-map',
        'weather',
      ].sort()
    );
    for (const d of Object.values(snap.fillEmptyDescription)) {
      expect(d.trim().length).toBeGreaterThan(0);
      expect(d.length).toBeLessThanOrEqual(500);
    }
    for (const r of snap.addIfAbsent) {
      expect(r.description.trim().length).toBeGreaterThan(0);
      expect(r.description.length).toBeLessThanOrEqual(500);
      expect(r.accepts[0].scheme).toBe('exact');
      expect(r.accepts[0].payTo).toBe('0x973a31858f4d2125f48c880542da11a2796f12d6');
      expect(r.accepts[0].amount).toMatch(/^\d+$/);
    }
    expect(JSON.stringify(snapshot)).not.toMatch(/0xe30f/i);
  });
});

describe('applySellerRefresh', () => {
  it('fills an empty description and a missing scheme, and keeps the seller payTo', () => {
    const out = bazaarListingFields(applySellerRefresh(base));
    expect(out.description).toBe(snap.fillEmptyDescription[emptyUrl]);
    expect(out.accepts[0].scheme).toBe('exact');
    expect(out.accepts[0].payTo).toBe(base.payTo);
    expect(out.accepts[0].amount).toBe('30000');
  });

  it('never overwrites a non-empty description or a stored scheme', () => {
    const kept = applySellerRefresh({ ...base, description: 'Seller wrote this', scheme: 'exact' });
    expect(kept.description).toBe('Seller wrote this');
    const other = applySellerRefresh({ ...base, scheme: 'upto' });
    expect(other.scheme).toBe('upto');
  });

  it('leaves rows outside the snapshot unchanged, including the erc20 fallback', () => {
    const other = { ...base, endpointUrl: 'https://other.example/x' };
    expect(applySellerRefresh(other)).toBe(other);
    expect(bazaarListingFields(other).accepts[0].scheme).toBe('erc20');
  });

  it('caps descriptions at 500 characters', () => {
    expect(capDescription('a'.repeat(600))).toHaveLength(500);
  });
});

describe('sellerRefreshSearchAdditions', () => {
  const none = async () => new Set<string>();

  it('adds all 11 routes for the seller query q=402.com.tr', async () => {
    const added = await sellerRefreshSearchAdditions('402.com.tr', [], none);
    expect(added).toHaveLength(11);
  });

  it('adds a route when the query matches its name', async () => {
    const added = await sellerRefreshSearchAdditions('weather', [], none);
    expect(added.map((r) => r.resource)).toContain('https://402.com.tr/api/x402/weather');
  });

  it('does not add a route already present or already public in the database', async () => {
    const present = await sellerRefreshSearchAdditions('stable-swap', ['https://402.com.tr/api/x402/stable-swap'], none);
    expect(present).toHaveLength(0);
    const inDb = await sellerRefreshSearchAdditions('stable-swap', [], async (urls) => new Set(urls));
    expect(inDb).toHaveLength(0);
  });

  it('adds nothing for an unrelated query', async () => {
    expect(await sellerRefreshSearchAdditions('sanctions screening xyz', [], none)).toHaveLength(0);
    expect(sellerRefreshRoutes()).toHaveLength(11);
  });
});

describe('probe reads description and scheme from the 402', () => {
  const challenge = {
    x402Version: 2,
    resource: { url: emptyUrl, description: 'Live seller description.' },
    accepts: [
      { scheme: 'exact', network: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', amount: '30000', asset: 'EPjF', payTo: '4au4N67H9KpfqgPC5yEu15Ac6weHJVNnkRQnW7sucgHX' },
      { scheme: 'exact', network: 'eip155:8453', amount: '30000', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', payTo: '0x973a31858f4d2125f48c880542da11a2796f12d6' },
    ],
  };

  it('reads the v2 PAYMENT-REQUIRED header', () => {
    const header = Buffer.from(JSON.stringify(challenge)).toString('base64');
    const { result } = evaluateX402Challenge(null, header, 'GET');
    expect(result?.success).toBe(true);
    expect(result?.challengeDescription).toBe('Live seller description.');
    expect(result?.scheme).toBe('exact');
  });

  it('reads the JSON body when there is no header', () => {
    const { result } = evaluateX402Challenge(challenge, undefined, 'GET');
    expect(result?.challengeDescription).toBe('Live seller description.');
    expect(result?.scheme).toBe('exact');
  });

  it('caps the description at 500 characters and ignores blanks', () => {
    expect(challengeDescription({ resource: { description: 'x'.repeat(700) } }, undefined)).toHaveLength(500);
    expect(challengeDescription({ resource: { description: '   ' } }, undefined)).toBeNull();
    expect(challengeDescription({ resource: 'https://a.example' }, undefined)).toBeNull();
  });
});

import { runRecheck, type RecheckRow } from '@/lib/recheck';

describe('recheck stores seller description and scheme from the live 402', () => {
  async function run(rows: RecheckRow[]) {
    const updates: Record<string, Record<string, unknown>> = {};
    await runRecheck({
      now: new Date('2027-01-02T12:00:00.000Z'),
      config: { newBatch: 10, failedBatch: 0, verifiedBatch: 10, timeBudgetMs: 30000, failedRetryMs: 86400000, concurrency: 1 },
      probe: async () => ({
        success: true,
        status: 'valid',
        message: 'Valid x402 v2 endpoint (GET)',
        x402Version: 'v2',
        scheme: 'exact',
        challengeDescription: 'From the seller 402.',
        paymentRequirements: {
          price: '0.03',
          priceAtomic: '30000',
          asset: 'USDC',
          network: 'eip155:8453',
          payTo: '0x973a31858f4d2125f48c880542da11a2796f12d6',
        },
      }),
      db: {
        listing: {
          findMany: async () => rows,
          update: async ({ where, data }) => {
            updates[where.id] = data;
            return data;
          },
        },
      },
    });
    return updates;
  }

  const base: RecheckRow = {
    id: 'empty',
    endpointUrl: 'https://402.com.tr/api/x402/activity-trend',
    category: null,
    checkStatus: 'valid',
    operatorType: 'third_party',
    verified402: true,
    lastCheckedAt: null,
    listingKind: 'x402',
    method: 'GET',
  };

  it('fills an empty description, stores the scheme, and keeps the live payTo', async () => {
    const updates = await run([{ ...base, description: null, scheme: null }]);
    const data = Object.values(updates)[0];
    expect(data).toBeDefined();
    expect(data.description).toBe('From the seller 402.');
    expect(data.scheme).toBe('exact');
    expect(data.payTo).toBe('0x973a31858f4d2125f48c880542da11a2796f12d6');
  });

  it('does not overwrite a stored description', async () => {
    const updates = await run([{ ...base, description: 'Existing text', scheme: 'exact' }]);
    const data = Object.values(updates)[0];
    expect(data.description).toBeUndefined();
  });
});
