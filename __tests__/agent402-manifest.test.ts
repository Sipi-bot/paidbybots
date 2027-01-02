const mockFindMany = jest.fn();
jest.mock('@/lib/db', () => ({ prisma: { listing: { findMany: (...args: unknown[]) => mockFindMany(...args) } } }));

import { MANIFEST_LIMIT_BYTES } from '@/lib/well-known-manifest';
import { ardDocument, openApiDocument } from '@/lib/discovery-docs';
import fs from 'node:fs';
import path from 'node:path';
import {
  FAST_TRACK_AMOUNT,
  FAST_TRACK_PRICE_USD,
} from '@/lib/fast-track';
import { GET as getManifest } from '@/app/.well-known/x402/route';
import { GET as getCatalog } from '@/app/.well-known/x402.json/route';

const ORIGIN = 'https://paidbybots.com';
const OPERATOR_PAY_TO = '0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2';
const RETIRED = '0x' + 'e30f';
const CATALOG_URL = ORIGIN + '/.well-known/x402.json';

// 1100 catalog-sized entries with long descriptions, like the live catalog (~680 KB).
function fixture(n = 1100) {
  return Array.from({ length: n }, (_, i) => ({
    endpointUrl: 'https://sipiteno.com/api/x402/tool-' + i,
    method: i % 5 === 0 ? 'POST' : 'GET',
    priceUsd: '0.005',
    asset: 'USDC',
    network: 'eip155:8453',
    payTo: OPERATOR_PAY_TO.toLowerCase(),
    description: ('tool-' + i + ': deterministic check for agents before they act. ').repeat(8),
  }));
}

beforeEach(() => {
  mockFindMany.mockReset();
  mockFindMany.mockResolvedValue(fixture());
});

describe('PaidByBots /.well-known/x402', () => {
  it('lists only PaidByBots own paid route on the same host', async () => {
    const res = await getManifest();
    expect(res.status).toBe(200);
    const text = await res.text();
    const doc = JSON.parse(text);
    expect(Buffer.byteLength(text)).toBeLessThan(MANIFEST_LIMIT_BYTES);
    expect(doc.version).toBe(1);
    expect(doc.resources).toHaveLength(1);
    for (const r of doc.resources) {
      expect(new URL(r.url).host).toBe('paidbybots.com');
    }
    expect(doc.resources[0]).toMatchObject({
      url: ORIGIN + '/api/submit/fast-track',
      method: 'POST',
      price: '0.25',
      payTo: OPERATOR_PAY_TO,
      accepts: [{
        scheme: 'exact',
        network: 'eip155:8453',
        amount: FAST_TRACK_AMOUNT,
        payTo: OPERATOR_PAY_TO,
      }],
    });
    expect(doc.instructions).toContain(CATALOG_URL);
    expect(res.headers.get('link')).toBe('<' + CATALOG_URL + '>; rel="related"');

    const openapi = openApiDocument() as { paths: Record<string, Record<string, unknown>> };
    expect(openapi.paths[new URL(doc.resources[0].url).pathname]?.post).toBeDefined();
  });

  it('keeps the full catalog reachable at /.well-known/x402.json', async () => {
    const rows = fixture();
    const res = await getCatalog();
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(mockFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { verified402: true, operatorType: 'first_party' },
    }));
    expect(doc.version).toBe(1);
    expect(doc.resources).toHaveLength(rows.length + 1);
    expect(doc.resources.slice(0, -1)).toEqual(rows.map(r => ({
      url: r.endpointUrl,
      method: r.method,
      price: r.priceUsd,
      asset: r.asset,
      network: r.network,
      payTo: r.payTo,
      description: r.description,
    })));
    const manifest = await (await getManifest()).json();
    const { accepts, ...entry } = manifest.resources[0];
    expect(accepts).toHaveLength(1);
    expect(doc.resources[doc.resources.length - 1]).toEqual(entry);
  });

  it('serves no retired wallet', async () => {
    for (const res of [await getManifest(), await getCatalog()]) {
      expect(res.status).toBe(200);
      const text = [await res.text(), JSON.stringify(Array.from(res.headers.entries()))].join('');
      expect(text.toLowerCase().split(RETIRED).length - 1).toBe(0);
    }
    expect(JSON.stringify(openApiDocument()).toLowerCase()).not.toContain(RETIRED);
  });
});

describe('PaidByBots OpenAPI payment annotations', () => {
  const doc = openApiDocument() as { paths: Record<string, Record<string, { 'x-payment-info'?: Record<string, unknown> }>> };

  it('annotates the paid fast-track route with its real x402 price and payTo', () => {
    const op = doc.paths['/api/submit/fast-track']?.post;
    expect(op).toBeDefined();
    expect(op['x-payment-info']).toMatchObject({
      required: true,
      price: FAST_TRACK_PRICE_USD,
      amount: FAST_TRACK_AMOUNT,
      payTo: OPERATOR_PAY_TO,
    });
  });

  it('keeps the free discovery routes free (no invented price)', () => {
    for (const p of ['/attribution-spec', '/discovery/resources', '/discovery/search', '/mcp', '/api/health-report', '/api/catalog']) {
      const ops = doc.paths[p];
      expect(ops).toBeDefined();
      for (const op of Object.values(ops)) {
        expect(op['x-payment-info']).toMatchObject({ required: false, price: '0' });
      }
    }
    const paid = Object.entries(doc.paths).flatMap(([p, ops]) =>
      Object.entries(ops).filter(([, op]) => op['x-payment-info']?.required === true).map(([m]) => `${m} ${p}`));
    expect(paid).toEqual(['post /api/submit/fast-track']);
  });
});

describe('PaidByBots catalog links', () => {
  it('advertises /.well-known/x402.json in discovery documents', () => {
    for (const file of ['app/llms.txt/route.ts', 'app/SKILL.md/route.ts']) {
      expect(fs.readFileSync(path.join(process.cwd(), file), 'utf8')).toContain('/.well-known/x402.json');
    }
    expect(ardDocument().resources.map(r => r.uri)).toContain(CATALOG_URL);
  });
});
