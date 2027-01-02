import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { JsonLd, serializeJsonLd } from '@/components/JsonLd';
import { webApiJsonLd } from '@/lib/seo';
import { plainDescription } from '@/lib/plain-description';
import { applySellerRefresh } from '@/lib/seller-refresh';
import { evaluateX402Challenge } from '@/lib/x402-probe';
import { persistSellerRefresh, readLiveSeller402, stalePrices, withLiveSellerPrices, type PersistRow } from '@/lib/seller-live-refresh';
import { runRecheck, type RecheckRow } from '@/lib/recheck';
import snapshot from '@/data/seller-402-refresh.json';
import firstParty from '@/data/first-party-routes.json';
import { GET as search } from '@/app/discovery/search/route';

const mockRows: Array<Record<string, unknown>> = [];
jest.mock('@/lib/db', () => ({
  prisma: {
    listing: {
      findMany: async (args: { where: Record<string, unknown>; select?: unknown }) => {
        const where = args.where as { endpointUrl?: { in?: string[] }; AND?: Array<Record<string, unknown>> };
        let match = where.endpointUrl;
        let publicOnly = false;
        for (const clause of where.AND ?? []) {
          if (clause.endpointUrl) match = clause.endpointUrl as { in?: string[] };
          if (clause.verified402 === true) publicOnly = true;
        }
        if (!match?.in) return [];
        return mockRows.filter((r) => match!.in!.includes(String(r.endpointUrl)) && (!publicOnly || r.verified402 === true));
      },
    },
  },
}));
jest.mock('@/lib/access-log', () => ({ logRequest: async () => undefined }));
jest.mock('@/lib/dashboard-stats', () => ({ recordDiscoveryImpressions: async () => undefined }));

const PAY = '0x973a31858f4d2125f48c880542da11a2796f12d6';
const TOKEN = 'https://402.com.tr/api/x402/token-price';
const payload = '</script><script>alert(1)</script>';

function challenge(description: string, amount = '2000', payTo = PAY) {
  return {
    x402Version: 2,
    resource: { url: TOKEN, description },
    accepts: [{ scheme: 'exact', network: 'eip155:8453', amount, asset: 'USDC', payTo }],
  };
}
function probe(description = 'Live description', amount = '2000', payTo = PAY) {
  return evaluateX402Challenge(challenge(description, amount, payTo), undefined, 'GET').result!;
}

const row: PersistRow = {
  id: 'token',
  endpointUrl: TOKEN,
  operatorType: 'third_party',
  verified402: true,
  checkStatus: 'valid',
  priceAtomic: '20000',
  priceUsd: '0.02',
  network: 'eip155:8453',
  asset: 'USDC',
  payTo: PAY,
  description: '',
  scheme: null,
};

function matches(stored: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (value && typeof value === 'object' && Array.isArray((value as { in?: unknown[] }).in)) {
      return (value as { in: unknown[] }).in.includes(stored[key]);
    }
    return (stored[key] ?? null) === (value ?? null);
  });
}

describe('JSON-LD rendering', () => {
  it('keeps a malicious listing description inside one script element', () => {
    const html = renderToStaticMarkup(
      createElement(JsonLd, { data: webApiJsonLd({ name: 'x', description: payload, endpointUrl: TOKEN, category: null }) })
    );
    expect(html.match(/<script/gi)).toHaveLength(1);
    expect(html.split('</script>')).toHaveLength(2);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain(String.fromCharCode(92) + 'u003c/script' + String.fromCharCode(92) + 'u003e');
    const inner = html.slice(html.indexOf('>') + 1, html.lastIndexOf('</script>'));
    expect(JSON.parse(inner).description).toBe(payload);
  });

  it('escapes HTML and line separator characters without changing the parsed data', () => {
    const data = { text: '<>&' + String.fromCharCode(0x2028, 0x2029) };
    const out = serializeJsonLd(data);
    const bs = String.fromCharCode(92);
    const expected = '{"text":"' + ['u003c', 'u003e', 'u0026', 'u2028', 'u2029'].map((c) => bs + c).join('') + '"}';
    expect(out).toBe(expected);
    expect(JSON.parse(out)).toEqual(data);
  });
});

describe('plain-text descriptions', () => {
  it('removes markup and control characters and caps the saved text', () => {
    expect(plainDescription('Before ' + payload + ' after')).toBe('Before after');
    expect(plainDescription('&lt;img src=x onerror=alert(1)&gt;Hello <b>world</b>')).toBe('Hello world');
    expect(plainDescription(payload)).toBeNull();
    expect(plainDescription('a' + String.fromCharCode(0) + 'b')).toBe('a b');
    expect(plainDescription('x'.repeat(900))).toHaveLength(500);
    expect(probe('<b>Hello</b> ' + 'y'.repeat(800)).challengeDescription!.length).toBe(500);
  });

  it('preserves every seller description in the 402.com.tr snapshot', () => {
    const d = snapshot as unknown as { fillEmptyDescription: Record<string, string>; addIfAbsent: Array<{ description: string }> };
    for (const value of [...Object.values(d.fillEmptyDescription), ...d.addIfAbsent.map((r) => r.description)]) {
      expect(plainDescription(value)).toBe(value);
    }
  });
});

describe('recheck scope', () => {
  const base: RecheckRow = {
    id: 'r', endpointUrl: 'https://402.com.tr/api/x402/activity-trend', category: null,
    checkStatus: 'valid', operatorType: 'third_party', verified402: true, lastCheckedAt: null,
    listingKind: 'x402', method: 'GET', description: null, scheme: null,
  };

  async function run(initial: RecheckRow, description = 'Live', conditional = false, concurrent = false) {
    const stored: Record<string, unknown> = { ...initial } as unknown as Record<string, unknown>;
    await runRecheck({
      config: { newBatch: 0, failedBatch: 0, verifiedBatch: 10, timeBudgetMs: 30000, concurrency: 1 },
      probe: async () => {
        if (concurrent) stored.description = 'Saved meanwhile';
        return {
          success: true, status: 'valid', message: 'ok', x402Version: 'v2', scheme: 'exact',
          challengeDescription: description,
          paymentRequirements: { price: '0.002', priceAtomic: '2000', asset: 'USDC', network: 'eip155:8453', payTo: PAY },
        };
      },
      db: {
        listing: {
          findMany: async ({ orderBy }) => (orderBy.lastCheckedAt ? [{ ...initial }] : []),
          update: async ({ data }) => Object.assign(stored, data),
          ...(conditional ? { updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
            if (!matches(stored, where)) return { count: 0 };
            Object.assign(stored, data);
            return { count: 1 };
          } } : {}),
        },
      },
    });
    return stored;
  }

  it.each([
    { endpointUrl: 'https://other.example/x', operatorType: 'third_party', scheme: 'upto' },
    { endpointUrl: 'https://other.example/x', operatorType: 'third_party', scheme: null },
    { endpointUrl: 'https://sipiteno.com/api/x402/x', operatorType: 'first_party', scheme: 'upto' },
    { endpointUrl: 'https://402.com.tr.evil.example/api/x402/x', operatorType: 'third_party', scheme: null },
    { endpointUrl: 'https://402.com.tr/api/x402/activity-trend', operatorType: 'third_party', scheme: 'upto' },
  ])('preserves the stored scheme and metadata outside the scoped gaps: %o', async (variant) => {
    const stored = await run({ ...base, ...variant }, 'Live', true);
    expect(stored.scheme).toBe(variant.scheme);
    if (!variant.endpointUrl.startsWith('https://402.com.tr/')) expect(stored.description).toBeNull();
  });

  it('saves sanitized, capped text and the live price for the scoped seller', async () => {
    const stored = await run({ ...base, endpointUrl: TOKEN }, '<b>Clean</b> ' + payload + ' ' + 'z'.repeat(700), true);
    expect(String(stored.description)).toMatch(/^Clean z+$/);
    expect(String(stored.description)).toHaveLength(500);
    expect(stored.scheme).toBe('exact');
    expect(stored.priceAtomic).toBe('2000');
    expect(stored.payTo).toBe(PAY);
  });

  it('does not overwrite a description saved while the probe was running', async () => {
    const stored = await run(base, 'From probe', true, true);
    expect(stored.description).toBe('Saved meanwhile');
    expect(stored.scheme).toBe('exact');
  });
});

describe('live prices', () => {
  it('lists the 20 stale prices and reads the replacement from an uncached unpaid GET', async () => {
    expect(Object.keys(stalePrices)).toHaveLength(20);
    const fetchMock = jest.fn(async () => new Response(JSON.stringify(challenge('Live', '2000')), { status: 402 }));
    const [out] = await withLiveSellerPrices([row], (url) => readLiveSeller402(url, fetchMock as unknown as typeof fetch));
    expect(out.priceAtomic).toBe('2000');
    expect(out.priceUsd).toBe('0.002');
    expect(out.payTo).toBe(PAY);
    expect(fetchMock).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ method: 'GET', cache: 'no-store' }));
  });

  it('fails closed when the live price is unavailable or the seller wallet differs', async () => {
    await expect(withLiveSellerPrices([row], async () => null)).rejects.toThrow('Live seller price unavailable');
    await expect(withLiveSellerPrices([row], async () => probe('x', '2000', '0x1111111111111111111111111111111111111111'))).rejects.toThrow();
  });

  it('does not change unrelated rows, hidden rows or already corrected prices', async () => {
    const read = jest.fn(async () => probe());
    const rows = [
      { ...row, endpointUrl: 'https://other.example/x' },
      { ...row, verified402: false },
      { ...row, operatorType: 'first_party' },
      { ...row, priceAtomic: '2000', priceUsd: '0.002' },
    ];
    expect(await withLiveSellerPrices(rows, read)).toEqual(rows);
    expect(read).not.toHaveBeenCalled();
  });

  it('persists live prices and metadata only on public rows and is idempotent', async () => {
    const stored: Array<Record<string, unknown>> = [
      { ...row },
      { ...row, id: 'hidden', endpointUrl: 'https://402.com.tr/api/x402/buy-credits', priceAtomic: '5000000', verified402: false },
      { ...row, id: 'held', endpointUrl: 'https://402.com.tr/api/x402/geocode', priceAtomic: '10000', checkStatus: 'held: payto_guard' },
      { ...row, id: 'other', endpointUrl: 'https://other.example/x' },
    ];
    const before = JSON.stringify(stored.slice(1));
    const db = {
      listing: {
        findMany: async () => stored.map((r) => ({ ...r })) as unknown as PersistRow[],
        updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
          let count = 0;
          for (const r of stored) if (matches(r, where)) { Object.assign(r, data); count++; }
          return { count };
        },
      },
    };
    const report = await persistSellerRefresh(db, async () => probe('<i>Live</i> description'));
    expect(report).toEqual({ pending: 1, updated: 1, failed: [] });
    expect(stored[0]).toMatchObject({ priceAtomic: '2000', priceUsd: '0.002', description: 'Live description', scheme: 'exact', payTo: PAY });
    expect(JSON.stringify(stored.slice(1))).toBe(before);
    expect(await persistSellerRefresh(db, async () => probe())).toEqual({ pending: 0, updated: 0, failed: [] });
  });
});

describe('hidden listings stay hidden', () => {
  const weather = 'https://402.com.tr/api/x402/weather';
  beforeEach(() => { mockRows.length = 0; });

  async function find() {
    const response = await search(new NextRequest('https://paidbybots.com/discovery/search?q=https%3A%2F%2F402.com.tr%2Fapi%2Fx402%2Fweather'));
    expect(response.status).toBe(200);
    const body = await response.json();
    return (body.resources as Array<{ resource: string }>).filter((r) => r.resource === weather);
  }

  it('adds the snapshot route only when no database row exists', async () => {
    expect(await find()).toHaveLength(1);
  });

  it.each([
    { verified402: false, checkStatus: 'invalid' },
    { verified402: false, checkStatus: 'held: payto_guard' },
    { verified402: false, checkStatus: 'not_probed' },
    { verified402: true, checkStatus: 'valid' },
  ])('does not restore a stored row through the snapshot: %o', async (state) => {
    const stored = { ...row, endpointUrl: weather, ...state };
    mockRows.push(stored);
    expect(await find()).toHaveLength(0);
    if (!state.verified402) {
      const hidden = { ...row, endpointUrl: 'https://402.com.tr/api/x402/activity-trend', ...state };
      expect(applySellerRefresh(hidden)).toBe(hidden);
    }
  });
});

describe('first-party seed', () => {
  it('leaves all 594 first-party entries unchanged on the current wallet', () => {
    const entries = firstParty as unknown as Array<Record<string, unknown>>;
    expect(entries).toHaveLength(594);
    for (const entry of entries) {
      expect(String(entry.payTo).toLowerCase()).toBe('0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2'.toLowerCase());
      const listing = {
        endpointUrl: String(entry.endpointUrl),
        description: (entry.description as string | null) ?? null,
        operatorType: 'first_party',
      };
      expect(applySellerRefresh(listing)).toBe(listing);
    }
  });
});
