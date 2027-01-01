import MockAdapter from 'axios-mock-adapter';
import axios from 'axios';
import dns from 'node:dns/promises';
import { NextRequest } from 'next/server';

jest.mock('@/lib/db', () => ({ prisma: {} }));
jest.mock('@/lib/access-log', () => ({
  logRequest: jest.fn(async () => undefined),
  clientIpFromHeaders: (headers: { get(name: string): string | null }) =>
    headers?.get?.('x-forwarded-for')?.split(',')[0]?.trim() || 'test-ip',
}));
jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));

import { prisma } from '@/lib/db';
import { POST as catalogPost, GET as catalogGet } from '@/app/mcp/catalog/route';
import {
  callCatalogTool,
  attributionLogForTests,
  resetCatalogStateForTests,
  CATALOG_TOOL_NAMES,
  catalogMcpInfoPayload,
} from '@/lib/mcp-catalog';

const PUBLIC_IP = '93.184.216.34';
const PAY_TO = '0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2';
const OTHER_PAY_TO = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const SELLER_URL = 'https://seller.example/api/quote';
const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

const accepts = [
  { scheme: 'exact', network: 'eip155:8453', amount: '10000', asset: BASE_USDC, payTo: PAY_TO, maxTimeoutSeconds: 60 },
];

const listing = {
  id: 'lst_1',
  endpointUrl: SELLER_URL,
  method: 'GET',
  name: 'quote',
  description: 'Seller quote API',
  category: 'finance',
  priceUsd: '0.01',
  priceAtomic: '10000',
  asset: 'USDC',
  network: 'eip155:8453',
  payTo: PAY_TO.toLowerCase(),
  x402Version: 'v2',
  operatorType: 'third_party',
  sellerWebsite: 'https://seller.example',
  verified402: true,
  lastCheckedAt: new Date('2026-12-30T10:00:00Z'),
  checkStatus: 'valid',
  priceMatchesListing: true,
};

type ListingDbMock = Record<string, unknown>;
const db = prisma as unknown as { listing: ListingDbMock };
const dnsLookup = dns.lookup as unknown as jest.Mock;

let mock: MockAdapter;

beforeEach(() => {
  mock = new MockAdapter(axios);
  resetCatalogStateForTests();
  db.listing = {
    findUnique: jest.fn(async ({ where }: { where: { id?: string; endpointUrl?: string } }) =>
      where.id === listing.id || where.endpointUrl === listing.endpointUrl ? listing : null),
    findMany: jest.fn(async () => [listing]),
    count: jest.fn(async () => 1),
  };
  dnsLookup.mockReset();
  dnsLookup.mockImplementation(async () => [{ address: PUBLIC_IP, family: 4 }]);
});

afterEach(() => {
  mock.restore();
});

function fakeRequest(ip = '1.2.3.4') {
  return { headers: { get: (name: string) => (name.toLowerCase() === 'x-forwarded-for' ? ip : null) } };
}

function rpc(body: unknown) {
  return new NextRequest('http://localhost/mcp/catalog', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify(body),
  });
}

async function callTool(name: string, args: Record<string, unknown>) {
  const res = await catalogPost(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }));
  return { status: res.status, json: await res.json() };
}

function stubProbe402(url: string, payTo: string = PAY_TO) {
  const challengeForPayTo = {
    x402Version: 2,
    accepts: [{ ...accepts[0], payTo }],
  };
  const header = Buffer.from(JSON.stringify(challengeForPayTo)).toString('base64');
  mock.onGet(url).reply(402, challengeForPayTo, { 'payment-required': header });
}

const settleReceipt = { success: true, settlement: { transaction: '0x' + 'ab'.repeat(32) } };
const settleHeader = Buffer.from(JSON.stringify(settleReceipt)).toString('base64');

describe('catalog MCP server setup', () => {
  it('tools/list exposes exactly the three catalog tools with correct annotations', async () => {
    const res = await catalogPost(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
    const json = await res.json();
    expect(json.result.tools.map((t: { name: string }) => t.name)).toEqual(CATALOG_TOOL_NAMES);
    const readOnly = json.result.tools.filter((t: { annotations: { readOnlyHint: boolean } }) => t.annotations.readOnlyHint).map((t: { name: string }) => t.name);
    expect(readOnly.sort()).toEqual(['get_endpoint', 'search_catalog']);
    const callToolDef = json.result.tools.find((t: { name: string }) => t.name === 'call_endpoint');
    expect(callToolDef.annotations.readOnlyHint).toBe(false);
    expect(callToolDef.annotations.openWorldHint).toBe(true);
  });

  it('initialize names the catalog server', async () => {
    const res = await catalogPost(rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }));
    const json = await res.json();
    expect(json.result.serverInfo.name).toBe('paidbybots-catalog');
    expect(json.result.instructions).toMatch(/never signs or custodies/);
  });

  it('GET returns an info payload naming the catalog server and tools, without invented numbers', async () => {
    const json = await (await catalogGet()).json();
    expect(json.name).toBe('paidbybots-catalog');
    expect(json.title).toBe('PaidByBots Catalog MCP');
    expect(json.tools).toEqual(CATALOG_TOOL_NAMES);
    expect(JSON.stringify(json)).toMatch(/pbb_ref=1/);
    expect(JSON.stringify(json)).not.toMatch(/\d{3,} (endpoints|sellers|listings)/);
  });
});

describe('search_catalog', () => {
  it('returns verified catalog listings with payTo and health info', async () => {
    const { json } = await callTool('search_catalog', { query: 'quote' });
    expect(json.result.isError).toBeUndefined();
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.total).toBe(1);
    expect(payload.results[0].pay_to).toBe(PAY_TO.toLowerCase());
    expect(payload.results[0].last_health_check.status).toBe('valid');
    expect(db.listing.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ AND: expect.arrayContaining([{ verified402: true }]) }) })
    );
  });

  it('paginates with limit and offset', async () => {
    db.listing.findMany = jest.fn(async ({ skip, take }: { skip?: number; take?: number }) =>
      Array.from({ length: take ?? 0 }, (_, i) => ({ ...listing, id: `lst_${(skip ?? 0) + i}` })));
    db.listing.count = jest.fn(async () => 40);
    const { json } = await callTool('search_catalog', { limit: 5, offset: 10 });
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.offset).toBe(10);
    expect(payload.returned).toBe(5);
    expect(db.listing.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ skip: 10, take: 5 }));
  });

  it('filters by max_price', async () => {
    db.listing.findMany = jest.fn(async () => [
      listing,
      { ...listing, id: 'lst_2', priceUsd: '9.99', priceAtomic: '9990000' },
    ]);
    const { json } = await callTool('search_catalog', { max_price: 1 });
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.total).toBe(1);
    expect(payload.results[0].id).toBe('lst_1');
  });

  it('rate limit trips on the 61st search from the same IP', async () => {
    for (let i = 0; i < 60; i += 1) {
      await callCatalogTool('search_catalog', {}, fakeRequest('5.5.5.5'));
    }
    const tripped = await callCatalogTool('search_catalog', {}, fakeRequest('5.5.5.5'));
    expect(tripped.isError).toBe(true);
    expect(tripped.content[0].text).toMatch(/rate_limited/);
    // A different IP is unaffected.
    const other = await callCatalogTool('search_catalog', {}, fakeRequest('6.6.6.6'));
    expect(other.isError).toBeUndefined();
  });
});

describe('get_endpoint', () => {
  it('serves full details with live 402 terms when the live probe matches the catalog', async () => {
    stubProbe402(SELLER_URL);
    const { json } = await callTool('get_endpoint', { id: 'lst_1' });
    expect(json.result.isError).toBeUndefined();
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.live_terms.pay_to).toBe(PAY_TO.toLowerCase());
    expect(payload.live_terms.price_atomic).toBe('10000');
    expect(payload.example_request.method).toBe('GET');
    expect(payload.example_request.headers['X-PAYMENT']).toMatch(/signed x402/);
  });

  it('hides the endpoint with a mismatch_hidden error when live payTo differs', async () => {
    stubProbe402(SELLER_URL, OTHER_PAY_TO);
    const { json } = await callTool('get_endpoint', { id: 'lst_1' });
    expect(json.result.isError).toBe(true);
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.error.code).toBe('mismatch_hidden');
    expect(payload.error.mismatch_fields).toContain('payTo');

    // While flagged, the endpoint is never served - even without re-probing.
    mock.reset();
    const second = await callTool('get_endpoint', { id: 'lst_1' });
    const secondPayload = JSON.parse(second.json.result.content[0].text);
    expect(secondPayload.error.code).toBe('mismatch_hidden');
    expect(mock.history.get.length).toBe(0);
  });

  it('hides the endpoint when the live price differs', async () => {
    const wrongPrice = { x402Version: 2, accepts: [{ ...accepts[0], amount: '20000' }] };
    mock.onGet(SELLER_URL).reply(402, wrongPrice, {
      'payment-required': Buffer.from(JSON.stringify(wrongPrice)).toString('base64'),
    });
    const { json } = await callTool('get_endpoint', { id: 'lst_1' });
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.error.code).toBe('mismatch_hidden');
    expect(payload.error.mismatch_fields).toContain('price');
  });

  it('fails closed when the seller cannot be probed', async () => {
    mock.onGet(SELLER_URL).reply(200, { ok: true });
    const { json } = await callTool('get_endpoint', { id: 'lst_1' });
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.error.code).toBe('probe_failed');
  });
});

describe('call_endpoint', () => {
  function stubHappyPath() {
    stubProbe402(SELLER_URL);
    mock.onGet(/pbb_ref=1/).reply(
      200,
      { result: 'quote-ok' },
      { 'x-payment-response': settleHeader }
    );
  }

  it('happy path: forwards buyer payment with attribution and returns settlement receipt', async () => {
    stubHappyPath();
    const { json } = await callTool('call_endpoint', { id: 'lst_1', payment: 'buyer-signed-payload', params: { q: 'eth' } });
    expect(json.result.isError).toBeUndefined();
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.paid).toBe(true);
    expect(payload.settled_transaction).toBe('0x' + 'ab'.repeat(32));
    expect(payload.payment.pay_to).toBe(PAY_TO.toLowerCase());
    expect(payload.payment.paid_to_seller_directly).toBe(true);

    const forwardCall = mock.history.get.find((h) => String(h.url ?? '').includes('pbb_ref=1'));
    expect(forwardCall).toBeDefined();
    const fwdHeaders = (forwardCall?.headers ?? {}) as Record<string, string | undefined>;
    expect(fwdHeaders['X-PaidByBots']).toBe('1');
    expect(fwdHeaders['X-PAYMENT']).toBe('buyer-signed-payload');
    expect(fwdHeaders['PAYMENT-SIGNATURE']).toBe('buyer-signed-payload');
    expect(String(forwardCall?.url ?? '')).toMatch(/pbb_ref=1/);
    expect(String(forwardCall?.url ?? '')).toMatch(/q=eth/);

    const log = attributionLogForTests();
    expect(log).toHaveLength(1);
    expect(log[0]).toEqual({
      endpointId: 'lst_1',
      endpointUrl: SELLER_URL,
      timestamp: expect.any(String),
      settledTx: '0x' + 'ab'.repeat(32),
      amount: '0.01',
      sellerPayTo: PAY_TO.toLowerCase(),
    });
  });

  it('mismatch on fresh 402: nothing forwarded, endpoint hidden, no charge', async () => {
    stubProbe402(SELLER_URL, OTHER_PAY_TO);
    const { json } = await callTool('call_endpoint', { id: 'lst_1', payment: 'buyer-signed-payload' });
    expect(json.result.isError).toBe(true);
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.error.code).toBe('mismatch_hidden');
    expect(mock.history.get.filter((h) => String(h.url ?? '').includes('pbb_ref=1'))).toHaveLength(0);
    // Refusal is recorded as an unsettled attribution entry (revshare audit trail).
    const refusals = attributionLogForTests();
    expect(refusals).toHaveLength(1);
    expect(refusals[0].settledTx).toBe('unsettled');
  });

  it('upstream failure: error result, no receipt, attribution logged as unsettled', async () => {
    stubProbe402(SELLER_URL);
    mock.onGet(/pbb_ref=1/).networkError();
    const { json } = await callTool('call_endpoint', { id: 'lst_1', payment: 'buyer-signed-payload' });
    expect(json.result.isError).toBe(true);
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.error.code).toBe('upstream_failed');
    expect(payload.error.note).toMatch(/Fail closed/);
    expect(attributionLogForTests()[0].settledTx).toBe('unsettled');
  });

  it('seller 402 after forwarded payment: payment_rejected, no receipt', async () => {
    stubProbe402(SELLER_URL);
    mock.onGet(/pbb_ref=1/).reply(402, { error: 'rejected' });
    const { json } = await callTool('call_endpoint', { id: 'lst_1', payment: 'buyer-signed-payload' });
    const payload = JSON.parse(json.result.content[0].text);
    expect(payload.error.code).toBe('payment_rejected');
    // The call was forwarded but not settled: logged as unsettled, no receipt.
    const rejected = attributionLogForTests();
    expect(rejected).toHaveLength(1);
    expect(rejected[0].settledTx).toBe('unsettled');
  });

  it('per-IP rate limit trips on the 13th forwarded call from the same IP', async () => {
    stubHappyPath();
    for (let i = 0; i < 12; i += 1) {
      const res = await callCatalogTool('call_endpoint', { id: 'lst_1', payment: 'p' }, fakeRequest('9.9.9.9'));
      expect(res.isError).toBeUndefined();
    }
    const limited = await callCatalogTool('call_endpoint', { id: 'lst_1', payment: 'p' }, fakeRequest('9.9.9.9'));
    const payload = JSON.parse(limited.content[0].text);
    expect(payload.error.code).toBe('rate_limited');
  });

  it('rejects private endpoint URLs before any request is made (SSRF)', async () => {
    db.listing.findUnique = jest.fn(async () => ({ ...listing, endpointUrl: 'http://10.0.0.5/steal' }));
    const { json } = await callTool('call_endpoint', { id: 'lst_1', payment: 'p' });
    const payload = JSON.parse(json.result.content[0].text);
    expect(json.result.isError).toBe(true);
    expect(payload.error.code).toBe('probe_failed');
    expect(mock.history.get).toHaveLength(0);
    expect(attributionLogForTests()).toHaveLength(0);
  });

  it('rejects redirect-to-private during the fresh probe (SSRF)', async () => {
    dnsLookup.mockImplementation(async (hostname: string) => {
      if (hostname === 'seller.example') return [{ address: PUBLIC_IP, family: 4 }];
      return [{ address: '10.0.0.5', family: 4 }];
    });
    mock.onGet(SELLER_URL).reply(302, null, { Location: 'http://internal-target.example/steal' });
    const { json } = await callTool('call_endpoint', { id: 'lst_1', payment: 'p' });
    const payload = JSON.parse(json.result.content[0].text);
    expect(json.result.isError).toBe(true);
    expect(payload.error.code).toBe('probe_failed');
    expect(mock.history.get.map((h) => h.url)).not.toContain('http://internal-target.example/steal');
  });
});

describe('catalog info payload', () => {
  it('describes the attribution mechanism honestly', () => {
    const info = catalogMcpInfoPayload('https://paidbybots.com');
    expect(info.endpoint).toBe('https://paidbybots.com/mcp/catalog');
    const note = JSON.stringify(info.attribution.note);
    expect(note).toMatch(/X-PaidByBots/);
    expect(note).toMatch(/relies on the seller echoing\/logging/);
  });
});
