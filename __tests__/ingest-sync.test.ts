import { map402IndexService, mapOpenApiDocument, mapWellKnownX402 } from '@/lib/importers/map';
import { importOriginFiles } from '@/lib/importers/fetch';
import { RequestBudget } from '@/lib/importers/types';
import { sampleUrlsFromRawManifest, versionFromRawManifest } from '@/lib/health-report';
import { rotationOffset, SELLER_ORIGINS } from '@/lib/ingest-sync';

describe('well-known manifest mapping', () => {
  it('keeps category, priceUsdc, POST method and USDC asset symbol', () => {
    const rows = mapWellKnownX402({ resources: [{
      url: 'https://sipiteno.com/api/x402/agent-payee-checks',
      description: 'Payee checks', category: 'payee', method: 'POST', priceUsdc: 0.02, x402Version: 2,
      accepts: [{ scheme: 'exact', network: 'eip155:8453', amount: '20000', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', payTo: '0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85' }],
    }] }, 'https://sipiteno.com/.well-known/x402');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ category: 'payee', method: 'POST', priceUsd: '0.02', priceAtomic: '20000', asset: 'USDC', name: 'agent-payee-checks', x402Version: '2' });
  });
  it('maps bare URL-string resources on the same origin', () => {
    const rows = mapWellKnownX402({ version: 1, resources: [
      'https://www.gero.uz/api/x402/verify_invoice',
      'https://evil.example/api/x402/a',
    ] }, 'https://www.gero.uz/.well-known/x402');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ endpointUrl: 'https://www.gero.uz/api/x402/verify_invoice', name: 'verify_invoice', hasWellKnownX402: true });
  });
  it('seller origins cover the warm verified sellers', () => {
    for (const origin of ['https://spec72.dev', 'https://api.speechischeap.com', 'https://arcanumfleet.com', 'https://www.gero.uz', 'https://api.clobradar.com']) {
      expect(SELLER_ORIGINS).toContain(origin);
    }
    const flattened = SELLER_ORIGINS.flat();
    for (const file of [
      'https://api.macaroonnetwork.com/.well-known/x402',
      'https://krdata-api.krdata.workers.dev/.well-known/x402.json',
      'https://krdata-dart-api.krdata.workers.dev/.well-known/x402.json',
      'https://convert.ioconnex.dev/.well-known/x402.json',
      'https://prices.ioconnex.dev/.well-known/x402.json',
      'https://search.ioconnex.dev/.well-known/x402.json',
      'https://trust.ioconnex.dev/.well-known/x402.json',
    ]) {
      expect(flattened).toContain(file);
    }
  });
  it('maps origin-level payment terms and price_usdc', () => {
    const rows = mapWellKnownX402({
      payment: { network: 'base', asset: 'USDC', pay_to: '0x7cc5aB4543372a6556C16c6F01e829c537F31871' },
      resources: [
        { url: 'https://convert.ioconnex.dev/paid/convert/pdf', method: 'POST', price_usdc: '0.008' },
        { url: 'https://convert.ioconnex.dev/paid/consent/{consent_id}', method: 'GET', price_usdc: '0.01' },
      ],
    }, 'https://convert.ioconnex.dev/.well-known/x402.json');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      method: 'POST', priceUsd: '0.008', priceAtomic: '8000', network: 'eip155:8453',
      payTo: '0x7cc5ab4543372a6556c16c6f01e829c537f31871',
    });
  });
  it('derives USD price from an atomic-only manifest amount', () => {
    const rows = mapWellKnownX402({ resources: [{
      url: 'https://api.macaroonnetwork.com/execute/example-v1', method: 'POST',
      accepts: [{ scheme: 'exact', network: 'eip155:8453', amount: '1500', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', payTo: '0x283fd6e58047b2436c4e4d5933602069baffd1b6' }],
    }] }, 'https://api.macaroonnetwork.com/.well-known/x402');
    expect(rows[0]).toMatchObject({ method: 'POST', priceUsd: '0.0015', priceAtomic: '1500', asset: 'USDC' });
  });
  it('keeps the first priced record for a shared MCP URL', () => {
    const rows = mapWellKnownX402({ resources: [
      { url: 'https://trust.ioconnex.dev/mcp', method: 'POST', price_usdc: '0.02' },
      { url: 'https://trust.ioconnex.dev/mcp', method: 'POST', price_usdc: '0.01' },
    ] }, 'https://trust.ioconnex.dev/.well-known/x402.json');
    expect(rows).toHaveLength(1);
    expect(rows[0].priceUsd).toBe('0.02');
  });
  it('maps nested OpenAPI x-payment-info terms', () => {
    const rows = mapOpenApiDocument({
      info: { title: 'KR Data' },
      servers: [{ url: 'https://krdata-api.krdata.workers.dev' }],
      paths: { '/v1/x402/area-summary': { get: {
        summary: 'Area summary', tags: ['Commercial Area'],
        'x-payment-info': {
          price: { mode: 'fixed', currency: 'USD', amount: '0.01' },
          protocols: [{ x402: { scheme: 'exact', network: 'eip155:8453', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', payTo: '0xf1e305e23ede4fcd02f053f2265addf43ca18c21', amountAtomic: '10000' } }],
        },
      } } },
    }, 'https://krdata-api.krdata.workers.dev/openapi.json');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      method: 'GET', priceUsd: '0.01', priceAtomic: '10000', asset: 'USDC',
      network: 'eip155:8453', payTo: '0xf1e305e23ede4fcd02f053f2265addf43ca18c21', hasOpenapi: true,
    });
  });
  it('fetches only exact discovery files for a grouped seller origin', async () => {
    const requested: string[] = [];
    const saved: string[] = [];
    const report = await importOriginFiles({
      origins: [['https://api.macaroonnetwork.com/openapi.json', 'https://api.macaroonnetwork.com/.well-known/x402']],
      budget: new RequestBudget(10, 0, async () => undefined),
      fetchImpl: async (input) => {
        const url = String(input);
        requested.push(url);
        if (url.endsWith('/llms.txt')) return new Response('Macaroon', { status: 200 });
        if (url.endsWith('/openapi.json')) return new Response(JSON.stringify({ paths: {} }), { status: 200 });
        return new Response(JSON.stringify({ resources: [{ url: 'https://api.macaroonnetwork.com/execute/example-v1', method: 'POST', price_usdc: '0.0015' }] }), { status: 200 });
      },
      save: async (row) => { saved.push(row.endpointUrl); return 'created'; },
    });
    expect(requested).toEqual([
      'https://api.macaroonnetwork.com/llms.txt',
      'https://api.macaroonnetwork.com/openapi.json',
      'https://api.macaroonnetwork.com/.well-known/x402',
    ]);
    expect(saved).toEqual(['https://api.macaroonnetwork.com/execute/example-v1']);
    expect(report).toMatchObject({ requests: 3, created: 1 });
  });
  it('rejects cross-host manifest entries', () => {
    const rows = mapWellKnownX402({ resources: [{ url: 'https://evil.example/api/x402/a', priceUsdc: 0.01 }] }, 'https://sipiteno.com/.well-known/x402');
    expect(rows).toHaveLength(0);
  });
  it('skips bazaar provenance from 402 index', () => {
    expect(map402IndexService({ url: 'https://a.example/x', source: 'bazaar' })).toBeNull();
  });
});

describe('health raw manifest fallback', () => {
  it('extracts urls and version from truncated manifest text', () => {
    const raw = '{"x402Version":2,"resources":[{"url":"https://sipiteno.com/api/x402/fx-rate"},{"url":"https://other.example/x"}';
    expect(sampleUrlsFromRawManifest(raw, 'sipiteno.com')).toEqual(['https://sipiteno.com/api/x402/fx-rate']);
    expect(versionFromRawManifest(raw)).toBe('2');
  });
});

describe('rotation offset', () => {
  it('stays inside the catalog', () => {
    const off = rotationOffset(new Date('2026-12-27T18:00:00Z'));
    expect(off).toBeGreaterThanOrEqual(0);
    expect(off).toBeLessThan(75010);
  });
});
