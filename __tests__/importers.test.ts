import { importMcpRegistry, importNohumans, importOriginFiles, importX402List } from '@/lib/importers/fetch';
import { mapNohumansListing, mapOpenApiDocument, mapWellKnownX402, toFirstPartyRow } from '@/lib/importers/map';
import { provenanceIsForbidden, urlIsForbiddenSource } from '@/lib/importers/policy';
import { upsertListing } from '@/lib/importers/persist';
import { RequestBudget } from '@/lib/importers/types';
import { directoryOrderBy } from '@/lib/ranking';

const PAY_TO = '0x1234567890123456789012345678901234567890';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('forbidden sources', () => {
  it('rejects CDP Bazaar and x402scan provenance and hosts', () => {
    expect(provenanceIsForbidden('imported:bazaar')).toBe(true);
    expect(provenanceIsForbidden('imported:x402scan')).toBe(true);
    expect(provenanceIsForbidden('submitted')).toBe(false);
    expect(urlIsForbiddenSource('https://www.x402scan.com/api')).toBe(true);
    expect(urlIsForbiddenSource('https://api.cdp.coinbase.com/platform/v2/x402/discovery/resources')).toBe(true);
    expect(urlIsForbiddenSource('https://x402-list.com/api/v1/services')).toBe(false);
    expect(urlIsForbiddenSource('http://127.0.0.1/openapi.json')).toBe(true);
  });
});

describe('x402 list importer', () => {
  it('stores attribution and does not fetch bazaar or x402scan rows', async () => {
    const urls: string[] = [];
    const saved: Array<{ source: string; endpointUrl: string; sourceLicense: string; checkStatus?: string | null }> = [];
    const fetchImpl = async (url: string) => {
      urls.push(url);
      if (url.includes('/services?')) {
        return jsonResponse({
          data: [
            {
              slug: 'allowed-weather',
              name: 'Weather',
              description: 'Forecasts',
              base_url: 'https://weather.example',
              category: 'Data',
              source: 'submitted',
              min_price_usd: 0.01,
              networks_caip2: ['eip155:8453'],
            },
            {
              slug: 'from-bazaar',
              name: 'Do not store',
              base_url: 'https://bazaar-seller.example/paid',
              source: 'imported:bazaar',
            },
            {
              slug: 'from-scan',
              name: 'Do not store either',
              base_url: 'https://scan-seller.example/paid',
              source: 'imported:x402scan',
            },
          ],
        });
      }
      if (url.endsWith('/allowed-weather')) {
        return jsonResponse({
          source: 'submitted',
          endpoints: [
            {
              method: 'GET',
              path: '/forecast',
              description: 'City forecast',
              price_usd: '0.02',
              asset: 'USDC',
              network: 'eip155:8453',
              payTo: PAY_TO,
            },
          ],
        });
      }
      return jsonResponse({ error: 'unexpected' }, 404);
    };

    const report = await importX402List({
      fetchImpl,
      budget: new RequestBudget(10, 0, async () => undefined),
      maxPages: 1,
      save: async (row) => {
        saved.push({ source: row.source, endpointUrl: row.endpointUrl, sourceLicense: row.sourceLicense, checkStatus: row.checkStatus });
        expect(row.operatorType).toBe('third_party');
        expect(row.sponsored).toBe(false);
        expect(row.claimed).toBe(false);
        expect(row.verified402).toBe(false);
        return 'created';
      },
    });

    expect(report.skippedForbidden).toBe(2);
    expect(saved).toEqual([
      {
        source: 'x402_list',
        endpointUrl: 'https://weather.example/forecast',
        sourceLicense: 'CC BY 4.0',
        checkStatus: undefined,
      },
      {
        source: 'x402_list',
        endpointUrl: 'https://weather.example',
        sourceLicense: 'CC BY 4.0',
        checkStatus: 'service_level',
      },
    ]);
    expect(urls.some((url) => url.includes('from-bazaar') || url.includes('from-scan') || url.includes('x402scan') || url.includes('cdp.coinbase'))).toBe(false);
  });

  it('reads wrapped detail resources and does not treat a bare base URL as a paid route', async () => {
    const saved: Array<{ endpointUrl: string; payTo: string | null; checkStatus?: string | null; verified402: boolean }> = [];
    const fetchImpl = async (url: string) => {
      if (url.includes('/services?')) {
        return jsonResponse({
          data: [
            { slug: 'mesh', name: 'Mesh', base_url: 'https://api.seller.example', source: 'submitted', min_price_usd: 0.02 },
            { slug: 'root-only', name: 'Root', base_url: 'https://root.seller.example', source: 'submitted' },
          ],
        });
      }
      if (url.endsWith('/mesh')) {
        return jsonResponse({
          data: {
            source: 'submitted',
            base_url: 'https://api.seller.example',
            endpoints: [
              {
                method: 'POST',
                path: '/api/osint',
                description: 'Profile lookup',
                is_active: true,
                pricing: [
                  { scheme: 'exact', network_caip2: 'eip155:42161', price: '100000', price_usd: '0.1000000000', pay_to: PAY_TO, asset_name: 'USD Coin' },
                  { scheme: 'exact', network_caip2: 'eip155:8453', price: '100000', price_usd: '0.1000000000', pay_to: PAY_TO, asset_name: 'USDC' },
                ],
              },
              { method: 'GET', path: '/api/retired', is_active: false, description: 'Retired' },
            ],
          },
        });
      }
      if (url.endsWith('/root-only')) {
        return jsonResponse({ data: { source: 'submitted', endpoints: [] } });
      }
      return jsonResponse({ error: 'unexpected' }, 404);
    };
    await importX402List({
      fetchImpl,
      budget: new RequestBudget(10, 0, async () => undefined),
      maxPages: 1,
      save: async (row) => {
        saved.push({
          endpointUrl: row.endpointUrl,
          payTo: row.payTo,
          checkStatus: row.checkStatus,
          verified402: row.verified402,
        });
        return 'created';
      },
    });
    expect(saved).toEqual([
      {
        endpointUrl: 'https://api.seller.example/api/osint',
        payTo: PAY_TO,
        checkStatus: undefined,
        verified402: false,
      },
      {
        endpointUrl: 'https://api.seller.example',
        payTo: null,
        checkStatus: 'service_level',
        verified402: false,
      },
      {
        endpointUrl: 'https://root.seller.example',
        payTo: null,
        checkStatus: 'service_level',
        verified402: false,
      },
    ]);
    expect(saved.some((row) => row.endpointUrl.includes('/retired'))).toBe(false);
  });

  it('stops when the request budget is exhausted', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return jsonResponse({
        data: [
          { slug: 'one', name: 'One', base_url: 'https://one.example', source: 'submitted' },
          { slug: 'two', name: 'Two', base_url: 'https://two.example', source: 'submitted' },
        ],
      });
    };
    await importX402List({
      fetchImpl,
      budget: new RequestBudget(1, 0, async () => undefined),
      maxPages: 3,
      save: async () => 'created',
    });
    expect(calls).toBe(1);
  });

  it('stops on HTTP 429', async () => {
    const fetchImpl = async () => new Response('slow down', { status: 429 });
    const report = await importX402List({
      fetchImpl,
      budget: new RequestBudget(5, 0, async () => undefined),
      save: async () => 'created',
    });
    expect(report.stoppedReason).toBe('Rate limited');
    expect(report.created).toBe(0);
  });
});

describe('nohumans importer', () => {
  it('keeps CC BY attribution and drops emails and personal names', async () => {
    const text = [
      JSON.stringify({
        id: 'wx',
        name: 'Weather feed',
        description: 'Forecasts',
        endpoint_url: 'https://seller.example/weather',
        category: 'data.weather',
        price_amount: '0.01',
        price_currency: 'USDC',
        chains: ['eip155:8453'],
        protocol: 'x402',
        email: 'secret@seller.example',
        seller_name: 'Ada Lovelace',
      }),
      JSON.stringify({
        endpoint_url: 'https://www.x402scan.com/api',
        source: 'x402scan',
        name: 'forbidden',
      }),
    ].join('\n');

    const saved: string[] = [];
    const report = await importNohumans({
      fetchImpl: async () => new Response(text, { status: 200 }),
      budget: new RequestBudget(1, 0, async () => undefined),
      maxRows: 10,
      save: async (row) => {
        const encoded = JSON.stringify(row);
        expect(encoded).not.toContain('secret@seller.example');
        expect(encoded).not.toContain('Ada Lovelace');
        expect(row.source).toBe('nohumans');
        expect(row.sourceLicense).toBe('CC BY 4.0');
        expect(row.sourceUrl).toContain('/v1/listings/wx');
        saved.push(row.endpointUrl);
        return 'created';
      },
    });
    expect(saved).toEqual(['https://seller.example/weather']);
    expect(report.skippedForbidden).toBe(1);
  });

  it('does not keep a personal name when mapping directly', () => {
    const row = mapNohumansListing({
      endpoint_url: 'https://seller.example/x',
      name: 'Service title',
      email: 'a@b.c',
      seller_name: 'Pat',
    });
    expect(row?.name).toBe('Service title');
    expect(JSON.stringify(row)).not.toContain('a@b.c');
    expect(JSON.stringify(row)).not.toContain('Pat');
  });
});

describe('MCP registry importer', () => {
  it('stores CC0 http remotes and does not mark them verified', async () => {
    const saved: Array<{ endpointUrl: string; sourceLicense: string; verified402: boolean }> = [];
    const report = await importMcpRegistry({
      fetchImpl: async () =>
        jsonResponse({
          servers: [
            {
              server: {
                name: 'io.example/weather',
                title: 'Weather MCP',
                description: 'Remote weather tools',
                remotes: [
                  { type: 'streamable-http', url: 'https://mcp.example/weather' },
                  { type: 'stdio' },
                ],
              },
            },
          ],
          metadata: { count: 1 },
        }),
      budget: new RequestBudget(2, 0, async () => undefined),
      maxPages: 1,
      save: async (row) => {
        saved.push({
          endpointUrl: row.endpointUrl,
          sourceLicense: row.sourceLicense,
          verified402: row.verified402,
        });
        expect(row.source).toBe('mcp_registry');
        expect(row.sponsored).toBe(false);
        return 'created';
      },
    });
    expect(report.created).toBe(1);
    expect(saved).toEqual([
      { endpointUrl: 'https://mcp.example/weather', sourceLicense: 'CC0', verified402: false },
    ]);
  });
});

describe('origin self-scan', () => {
  it('reads openapi.json and .well-known/x402 and ignores contact email', async () => {
    const saved: Array<{ endpointUrl: string; hasOpenapi: boolean; hasWellKnownX402: boolean; sourceUrl: string }> = [];
    const report = await importOriginFiles({
      origins: ['https://seller.example/anything', 'https://x402scan.com'],
      budget: new RequestBudget(10, 0, async () => undefined),
      fetchImpl: async (url) => {
        if (url.endsWith('/openapi.json')) {
          return jsonResponse({
            openapi: '3.1.0',
            info: { title: 'Seller', contact: { email: 'hidden@seller.example', name: 'Hidden Name' } },
            servers: [{ url: 'https://seller.example' }],
            paths: {
              '/paid': {
                get: {
                  summary: 'Paid data',
                  'x-payment-info': {
                    price: '0.25',
                    asset: 'USDC',
                    network: 'base',
                    payTo: PAY_TO,
                  },
                },
              },
            },
          });
        }
        if (url.endsWith('/.well-known/x402')) {
          return jsonResponse({
            version: 1,
            resources: [
              { url: 'https://seller.example/other', method: 'GET', price: '1', asset: 'USDC', network: 'eip155:8453', payTo: PAY_TO },
            ],
          });
        }
        return jsonResponse({}, 404);
      },
      save: async (row) => {
        expect(JSON.stringify(row)).not.toContain('hidden@seller.example');
        expect(JSON.stringify(row)).not.toContain('Hidden Name');
        saved.push({
          endpointUrl: row.endpointUrl,
          hasOpenapi: row.hasOpenapi,
          hasWellKnownX402: row.hasWellKnownX402,
          sourceUrl: row.sourceUrl,
        });
        return 'created';
      },
    });
    expect(report.skippedForbidden).toBe(1);
    expect(saved).toEqual([
      {
        endpointUrl: 'https://seller.example/paid',
        hasOpenapi: true,
        hasWellKnownX402: false,
        sourceUrl: 'https://seller.example/openapi.json',
      },
      {
        endpointUrl: 'https://seller.example/other',
        hasOpenapi: false,
        hasWellKnownX402: true,
        sourceUrl: 'https://seller.example/.well-known/x402',
      },
    ]);
    expect(saved[0] && mapOpenApiDocument).toBeTruthy();
  });
});

describe('first-party seed', () => {
  it('forces first_party, clears sponsored, and drops contact email', async () => {
    const row = toFirstPartyRow({
      endpointUrl: 'https://sipiteno.example/route',
      priceUsd: '0.01',
      asset: 'USDC',
      network: 'base',
      payTo: PAY_TO,
      sponsored: true,
      operatorType: 'third_party',
      email: 'owner@sipiteno.example',
      contactEmail: 'owner@sipiteno.example',
    });
    expect(row.operatorType).toBe('first_party');
    expect(row.sponsored).toBe(false);
    expect(row.network).toBe('eip155:8453');
    expect(row.priceAtomic).toBe('10000');
    expect(JSON.stringify(row)).not.toContain('owner@sipiteno.example');

    const stored: Record<string, unknown>[] = [];
    const outcome = await upsertListing(
      {
        listing: {
          findUnique: async () => null,
          create: async ({ data }) => {
            stored.push(data);
            return data;
          },
          update: async () => ({}),
        },
      },
      row
    );
    expect(outcome).toBe('created');
    expect(stored[0]?.operatorType).toBe('first_party');
    expect(stored[0]?.sponsored).toBe(false);
  });

  it('does not let an import overwrite a first-party row', async () => {
    let updates = 0;
    const outcome = await upsertListing(
      {
        listing: {
          findUnique: async () => ({ id: '1', operatorType: 'first_party', claimed: true, verified402: true }),
          create: async () => ({}),
          update: async () => {
            updates += 1;
            return {};
          },
        },
      },
      {
        ...toFirstPartyRow({ endpointUrl: 'https://sipiteno.example/route' }),
        operatorType: 'third_party',
        source: 'x402_list',
        claimed: false,
      }
    );
    expect(outcome).toBe('skipped');
    expect(updates).toBe(0);
  });
});

describe('ranking', () => {
  it('puts operator-owned listings first, before any sponsored slot', () => {
    const plain = JSON.stringify(directoryOrderBy(false));
    const featured = JSON.stringify(directoryOrderBy(true));
    expect(directoryOrderBy(false)[0]).toEqual({ operatorType: 'asc' });
    expect(directoryOrderBy(true)[0]).toEqual({ operatorType: 'asc' });
    expect(plain).not.toContain('sponsored');
    expect(featured).toContain('sponsored');
  });
});

describe('claimed listing discovery refresh', () => {
  it('ORs discovery flags onto a claimed row without touching seller fields', async () => {
    const updates: Array<Record<string, unknown>> = [];
    const incoming = {
      ...toFirstPartyRow({ endpointUrl: 'https://seller.example/paid', priceUsd: '9.99' }),
      operatorType: 'third_party' as const,
      source: 'origin_file' as const,
      claimed: false,
      hasOpenapi: true,
      hasWellKnownX402: true,
      hasLlmsTxt: true,
    };
    const outcome = await upsertListing(
      {
        listing: {
          findUnique: async () => ({
            id: 'claimed-1',
            operatorType: 'third_party',
            claimed: true,
            verified402: true,
            checkStatus: 'valid',
            name: 'Seller name',
            hasOpenapi: false,
            hasWellKnownX402: false,
            hasLlmsTxt: false,
          }),
          create: async () => ({}),
          update: async ({ data }) => {
            updates.push(data);
            return {};
          },
        },
      },
      incoming
    );
    expect(outcome).toBe('updated');
    expect(updates).toEqual([{ hasOpenapi: true, hasWellKnownX402: true, hasLlmsTxt: true }]);
  });

  it('never clears a stored discovery flag from a sparse source', async () => {
    let updates = 0;
    const outcome = await upsertListing(
      {
        listing: {
          findUnique: async () => ({
            id: 'claimed-2',
            operatorType: 'third_party',
            claimed: true,
            verified402: true,
            hasOpenapi: true,
            hasWellKnownX402: true,
            hasLlmsTxt: true,
          }),
          create: async () => ({}),
          update: async () => {
            updates += 1;
            return {};
          },
        },
      },
      {
        ...toFirstPartyRow({ endpointUrl: 'https://seller.example/paid' }),
        operatorType: 'third_party',
        source: '402_index',
        claimed: false,
      }
    );
    expect(outcome).toBe('skipped');
    expect(updates).toBe(0);
  });

  it('maps plain string well-known resources and dedupes resourceCatalog', () => {
    const rows = mapWellKnownX402(
      {
        version: 1,
        resources: [
          'https://seller.example/_api/x402/a',
          'https://seller.example/_api/x402/b',
          'https://evil.example/_api/x402/c',
        ],
        resourceCatalog: [
          { url: 'https://seller.example/_api/x402/a', method: 'POST', name: 'Route A', accepts: [] },
        ],
      },
      'https://seller.example/.well-known/x402'
    );
    expect(rows.map((row) => row.endpointUrl)).toEqual([
      'https://seller.example/_api/x402/a',
      'https://seller.example/_api/x402/b',
    ]);
    expect(rows[0]).toMatchObject({ name: 'Route A', method: 'POST', hasWellKnownX402: true });
    expect(rows[1]).toMatchObject({ hasWellKnownX402: true });
  });

  it('sets hasLlmsTxt on origin rows when llms.txt is served', async () => {
    const saved: Array<{ endpointUrl: string; hasLlmsTxt: boolean; hasOpenapi: boolean }> = [];
    await importOriginFiles({
      origins: ['https://seller.example'],
      budget: new RequestBudget(10, 0, async () => undefined),
      fetchImpl: async (url) => {
        if (url.endsWith('/llms.txt')) {
          return new Response('# Seller\nPaid routes.', { status: 200 });
        }
        if (url.endsWith('/openapi.json')) {
          return jsonResponse({
            openapi: '3.1.0',
            info: { title: 'Seller' },
            servers: [{ url: 'https://seller.example' }],
            paths: {
              '/paid': {
                post: { summary: 'Paid', 'x-payment-info': { price: '0.01', asset: 'USDC', network: 'base', payTo: PAY_TO } },
              },
            },
          });
        }
        return jsonResponse({}, 404);
      },
      save: async (row) => {
        saved.push({ endpointUrl: row.endpointUrl, hasLlmsTxt: row.hasLlmsTxt, hasOpenapi: row.hasOpenapi });
        return 'updated';
      },
    });
    expect(saved).toEqual([
      { endpointUrl: 'https://seller.example/paid', hasLlmsTxt: true, hasOpenapi: true },
    ]);
  });
});

describe('host claim inheritance on ingest', () => {
  const claimedHostRow = {
    id: 'host-row',
    endpointUrl: 'https://seller.example',
    operatorType: 'third_party',
    claimed: true,
    claimMethod: 'well_known_file',
    claimedAt: new Date('2026-12-27T00:00:00Z'),
    verified402: false,
  };
  const incomingRow = (endpointUrl: string) => ({
    ...toFirstPartyRow({ endpointUrl, priceUsd: '0.02', payTo: PAY_TO }),
    operatorType: 'third_party' as const,
    source: 'origin_file' as const,
    claimed: false,
  });

  it('claims a newly ingested listing on an already host-claimed host', async () => {
    const stored: Record<string, unknown>[] = [];
    const outcome = await upsertListing(
      {
        listing: {
          findUnique: async () => null,
          findMany: async () => [claimedHostRow],
          create: async ({ data }) => {
            stored.push(data);
            return data;
          },
          update: async () => ({}),
        },
      },
      incomingRow('https://seller.example/api/new-route')
    );
    expect(outcome).toBe('created');
    expect(stored[0]).toMatchObject({
      claimed: true,
      claimMethod: 'well_known_file',
      claimedAt: claimedHostRow.claimedAt,
      priceUsd: '0.02',
      payTo: PAY_TO,
    });
  });

  it('claims an existing unclaimed listing when its host is host-claimed', async () => {
    const updates: Record<string, unknown>[] = [];
    const outcome = await upsertListing(
      {
        listing: {
          findUnique: async () => ({
            id: 'sibling-1',
            endpointUrl: 'https://seller.example/api/paid',
            operatorType: 'third_party',
            claimed: false,
            verified402: true,
            checkStatus: 'valid',
          }),
          findMany: async () => [claimedHostRow],
          create: async () => ({}),
          update: async ({ data }) => {
            updates.push(data);
            return {};
          },
        },
      },
      incomingRow('https://seller.example/api/paid')
    );
    expect(outcome).toBe('updated');
    expect(updates[0]).toMatchObject({
      claimed: true,
      claimMethod: 'well_known_file',
      verified402: true,
    });
  });

  it('does not inherit a signature claim or a claim from another host', async () => {
    for (const candidate of [
      { ...claimedHostRow, claimMethod: 'eip191_signature' },
      { ...claimedHostRow, endpointUrl: 'https://api.seller.example' },
      { ...claimedHostRow, endpointUrl: 'https://other.example/seller.example' },
    ]) {
      const stored: Record<string, unknown>[] = [];
      await upsertListing(
        {
          listing: {
            findUnique: async () => null,
            findMany: async () => [candidate],
            create: async ({ data }) => {
              stored.push(data);
              return data;
            },
            update: async () => ({}),
          },
        },
        incomingRow('https://seller.example/api/new-route')
      );
      expect(stored[0]?.claimed).toBe(false);
      expect(stored[0]?.claimMethod).toBeUndefined();
    }
  });
});
