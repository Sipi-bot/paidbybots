import MockAdapter from 'axios-mock-adapter';
import axios from 'axios';

jest.mock('@/lib/db', () => ({ prisma: {} }));
jest.mock('@/lib/access-log', () => ({ logRequest: jest.fn(async () => undefined) }));

import { prisma } from '@/lib/db';
import { MCP_TOOLS } from '@/lib/mcp-jsonrpc';
import { DIRECTORY_TOOLS, DIRECTORY_TOOL_NAMES, validateArgs, callDirectoryTool } from '@/lib/mcp-directory';
import { dedupePaymentOptions, listPaymentOptions, probeX402Endpoint } from '@/lib/x402-probe';
import { atomicToDecimal } from '@/lib/payment-display';
import { POST as directoryPost, GET as directoryGet, OPTIONS as directoryOptions } from '@/app/mcp/directory/route';
import { POST as mcpPost, OPTIONS as mcpOptions } from '@/app/mcp/route';
import { GET as challengeGet } from '@/app/.well-known/openai-apps-challenge/route';
import { NextRequest } from 'next/server';
import serverJson from '@/server.json';

const DT = 'https://sipiteno.com/api/x402/domain-trust';
const PAY_TO = '0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2';
const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const BSC_USDC = '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d';

const accepts = [
  { scheme: 'exact', network: 'eip155:8453', amount: '10000', asset: BASE_USDC, payTo: PAY_TO, maxTimeoutSeconds: 60 },
  { scheme: 'exact', network: 'eip155:56', amount: '10000000000000000', asset: BSC_USDC, payTo: PAY_TO, maxTimeoutSeconds: 300 },
];
const challenge = { x402Version: 2, accepts };
const header = Buffer.from(JSON.stringify(challenge)).toString('base64');

const listing = {
  id: 'lst_dt',
  endpointUrl: DT,
  name: 'domain-trust',
  description: 'Domain trust check',
  category: 'compliance',
  priceUsd: '0.01',
  priceAtomic: '10000',
  asset: 'USDC',
  network: 'eip155:8453',
  payTo: PAY_TO.toLowerCase(),
  method: 'GET',
  listingKind: 'x402',
  verified402: true,
  checkStatus: 'valid',
  lastCheckedAt: new Date('2026-12-30T10:00:00Z'),
  operatorType: 'first_party',
  sellerWebsite: 'https://sipiteno.com',
  sourceUrl: 'https://sipiteno.com/.well-known/x402',
  termsUrl: null,
  privacyUrl: null,
  sellerContact: null,
  x402Version: 'v2',
  updatedAt: new Date('2026-12-30T10:00:00Z'),
};

const db = prisma as unknown as Record<string, unknown>;

beforeEach(() => {
  db.listing = {
    findUnique: jest.fn(async ({ where }: { where: { endpointUrl: string } }) => (where.endpointUrl === DT ? listing : null)),
    findMany: jest.fn(async () => [listing]),
    count: jest.fn(async () => 1),
  };
  db.accessLog = { findMany: jest.fn(async () => []) };
});

function rpc(path: 'directory' | 'mcp', body: unknown, raw?: string) {
  const url = path === 'directory' ? 'http://localhost/mcp/directory' : 'http://localhost/mcp';
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: raw ?? JSON.stringify(body),
  });
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = await directoryPost(rpc('directory', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }));
  return { status: res.status, json: await res.json(), headers: res.headers };
}

describe('directory tools/list', () => {
  it('lists exactly the 6 discovery tools, each titled and annotated, with no call_service', async () => {
    const res = await directoryPost(rpc('directory', { jsonrpc: '2.0', id: 1, method: 'tools/list' }));
    const json = await res.json();
    const tools = json.result.tools as Array<{ name: string; title?: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }; inputSchema: { additionalProperties?: boolean }; outputSchema: { type: string } }>;
    expect(tools.map((t) => t.name)).toEqual([
      'search_apis',
      'get_api',
      'get_quote',
      'list_recent_changes',
      'seller_health',
      'directory_stats',
    ]);
    expect(tools.some((t) => t.name === 'call_service')).toBe(false);
    for (const tool of tools) {
      expect(typeof tool.title).toBe('string');
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.annotations.destructiveHint).toBe(false);
      expect(tool.annotations.idempotentHint).toBe(true);
      expect(typeof tool.annotations.openWorldHint).toBe('boolean');
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(tool.outputSchema.type).toBe('object');
    }
    const open = tools.filter((t) => t.annotations.openWorldHint).map((t) => t.name).sort();
    expect(open).toEqual(['get_quote', 'seller_health']);
  });

  it('initialize returns the directory serverInfo and discovery-only instructions', async () => {
    const res = await directoryPost(rpc('directory', { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }));
    const json = await res.json();
    expect(json.result.serverInfo).toEqual({
      name: 'com.paidbybots/directory',
      title: 'PaidByBots x402 API directory',
      version: '1.0.0',
      websiteUrl: 'https://paidbybots.com',
    });
    expect(json.result.instructions).toMatch(/never signs, never forwards and never originates a payment/);
  });

  it('GET returns an info doc naming the 6 tools', async () => {
    const json = await (await directoryGet()).json();
    expect(json.tools).toEqual(DIRECTORY_TOOL_NAMES);
  });
});

describe('directory tools with valid args', () => {
  it('search_apis returns listing summaries', async () => {
    const { json } = await call('search_apis', { query: 'domain' });
    expect(json.result.isError).toBeUndefined();
    expect(json.result.structuredContent.found).toBe(1);
    expect(json.result.structuredContent.apis[0]).toMatchObject({ url: DT, price_usd: '0.01', networks: ['eip155:8453'] });
  });

  it('get_api returns one listing in full', async () => {
    const { json } = await call('get_api', { url: DT });
    expect(json.result.structuredContent).toMatchObject({ url: DT, price_atomic: '10000', verified: true });
    expect(json.result.structuredContent.seller.docs_url).toBe('https://sipiteno.com/.well-known/x402');
  });

  it('list_recent_changes returns changes', async () => {
    const { json } = await call('list_recent_changes', { days: 7 });
    expect(json.result.structuredContent.period_days).toBe(7);
    expect(json.result.structuredContent.changes).toHaveLength(1);
  });

  it('directory_stats returns totals with generatedAt', async () => {
    const { json } = await call('directory_stats', {});
    expect(typeof json.result.structuredContent.generatedAt).toBe('string');
    expect(json.result.structuredContent.listings.total).toBe(1);
  });
});

describe('get_quote on domain-trust (mocked unpaid 402)', () => {
  let mock: MockAdapter;
  beforeEach(() => {
    mock = new MockAdapter(axios);
  });
  afterEach(() => mock.restore());

  it('shows 0.01 USDC on Base and 0.01 USDC on BSC, no duplicates, and sends no payment header', async () => {
    mock.onGet(DT).reply(402, challenge, { 'payment-required': header });
    const { json } = await call('get_quote', { url: DT });
    const sc = json.result.structuredContent;
    expect(json.result.isError).toBeUndefined();
    expect(sc.paid).toBe(false);
    expect(sc.http_status).toBe(402);
    expect(sc.x402_version).toBe('v2');
    expect(sc.accepts.map((a: { network: string; price: string; asset: string }) => [a.network, a.price, a.asset])).toEqual([
      ['eip155:8453', '0.01', 'USDC'],
      ['eip155:56', '0.01', 'USDC'],
    ]);
    for (const req of mock.history.get) {
      const names = Object.keys(req.headers ?? {}).map((k) => k.toLowerCase());
      expect(names).not.toContain('payment-signature');
      expect(names).not.toContain('x-payment');
    }
  });

  it('reports a timeout as "did not answer" and quotes no price', async () => {
    const result = await callDirectoryTool('get_quote', { url: DT }, {
      probe: async () => ({ success: false, status: 'error', message: 'Request timeout (10s)' }),
    });
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error).toMatch(/did not answer/);
    expect(JSON.stringify(result.structuredContent)).not.toMatch(/"price"/);
  });
});

describe('directory failures are clear', () => {
  it('bad JSON is 400 / -32700', async () => {
    const res = await directoryPost(rpc('directory', null, '{bad'));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe(-32700);
  });

  it('unknown method is -32601', async () => {
    const res = await directoryPost(rpc('directory', { jsonrpc: '2.0', id: 2, method: 'resources/list' }));
    expect((await res.json()).error.code).toBe(-32601);
  });

  it('unknown tool and call_service are -32602 listing valid names', async () => {
    for (const name of ['nope', 'call_service']) {
      const { json } = await call(name, {});
      expect(json.error.code).toBe(-32602);
      expect(json.error.message).toContain('search_apis, get_api, get_quote, list_recent_changes, seller_health, directory_stats');
    }
  });

  it('invalid args are isError and name the field', async () => {
    expect((await call('get_api', {})).json.result.structuredContent.error).toContain('"url"');
    expect((await call('search_apis', { limit: 100 })).json.result.structuredContent.error).toContain('"limit"');
    expect((await call('search_apis', { bogus: 1 })).json.result.structuredContent.error).toContain('"bogus"');
    expect((await call('list_recent_changes', { days: 31 })).json.result.structuredContent.error).toContain('"days"');
    expect((await call('get_api', { url: 5 })).json.result.isError).toBe(true);
    expect(validateArgs('seller_health', { domain: '' })).toContain('"domain"');
  });

  it('unknown listing says to use search_apis', async () => {
    const { json } = await call('get_api', { url: 'https://example.com/none' });
    expect(json.result.isError).toBe(true);
    expect(json.result.structuredContent.error).toBe('No listing for URL https://example.com/none. Use search_apis.');
  });

  it('private URL is refused before any lookup or fetch', async () => {
    const { json } = await call('get_quote', { url: 'http://127.0.0.1/' });
    expect(json.result.isError).toBe(true);
    expect(json.result.structuredContent.error).toMatch(/private or local/);
    expect((db.listing as { findUnique: jest.Mock }).findUnique).not.toHaveBeenCalled();
  });
});

describe('existing /mcp', () => {
  it('tools/list still returns the same 6 tools, now titled and annotated', async () => {
    const res = await mcpPost(rpc('mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }));
    const tools = (await res.json()).result.tools as Array<{ name: string; title?: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }; inputSchema: { additionalProperties?: boolean }; outputSchema: { type: string } }>;
    expect(tools.map((t) => t.name)).toEqual([
      'search_services',
      'get_service',
      'call_service',
      'check_before_pay',
      'list_changes',
      'seller_health_report',
    ]);
    for (const tool of tools) {
      expect(typeof tool.title).toBe('string');
      expect(typeof tool.annotations.readOnlyHint).toBe('boolean');
      expect(typeof tool.annotations.destructiveHint).toBe('boolean');
      expect(typeof tool.annotations.openWorldHint).toBe('boolean');
    }
    expect(tools.find((t) => t.name === 'call_service')?.annotations.readOnlyHint).toBe(false);
    expect(MCP_TOOLS.filter((t) => t.name !== 'call_service').every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  it('check_before_pay on domain-trust: 0.01 on Base and BSC, no duplicates', async () => {
    const mock = new MockAdapter(axios);
    mock.onGet(DT).reply(402, challenge, { 'payment-required': header });
    const res = await mcpPost(rpc('mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_before_pay', arguments: { url: DT } } }));
    const body = JSON.parse((await res.json()).result.content[0].text);
    expect(body.options.map((o: { network: string; price: string; asset: string }) => [o.network, o.price, o.asset])).toEqual([
      ['eip155:8453', '0.01', 'USDC'],
      ['eip155:56', '0.01', 'USDC'],
    ]);
    mock.restore();
  });

  it('check_before_pay still refuses private URLs', async () => {
    const res = await mcpPost(rpc('mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_before_pay', arguments: { url: 'http://127.0.0.1/' } } }));
    const body = JSON.parse((await res.json()).result.content[0].text);
    expect(body.message).toMatch(/private or local/);
  });
});

describe('price decoding and dedupe', () => {
  it('uses 18 decimals for BSC USDC and 6 for Base USDC', () => {
    expect(atomicToDecimal('10000000000000000', BSC_USDC, 'eip155:56')).toBe('0.01');
    expect(atomicToDecimal('10000000000000000', 'USDC', 'eip155:56')).toBe('0.01');
    expect(atomicToDecimal('10000', 'USDC', 'eip155:8453')).toBe('0.01');
    expect(atomicToDecimal('10000', 'USDC')).toBe('0.01');
  });

  it('dedupes identical options and keeps distinct ones', () => {
    const options = listPaymentOptions([...accepts, ...accepts]);
    expect(options).toHaveLength(2);
    expect(dedupePaymentOptions(options)).toHaveLength(2);
  });

  it('probe of a private host is refused', async () => {
    const result = await probeX402Endpoint('http://10.0.0.1/');
    expect(result.failureClass).toBe('private_url');
  });
});

describe('CORS and challenge route', () => {
  const expected = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
    'access-control-expose-headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
  };

  it('OPTIONS and POST on both endpoints carry the sipiteno CORS headers', async () => {
    for (const res of [
      await directoryOptions(),
      await mcpOptions(),
      await directoryPost(rpc('directory', { jsonrpc: '2.0', id: 1, method: 'ping' })),
      await mcpPost(rpc('mcp', { jsonrpc: '2.0', id: 1, method: 'ping' })),
      await directoryPost(rpc('directory', null, 'x')),
    ]) {
      for (const [k, v] of Object.entries(expected)) expect(res.headers.get(k)).toBe(v);
    }
  });

  it('openai-apps-challenge is 404 until the env value is set, then plain text', async () => {
    const prev = process.env.OPENAI_APPS_CHALLENGE;
    delete process.env.OPENAI_APPS_CHALLENGE;
    expect((await challengeGet()).status).toBe(404);
    process.env.OPENAI_APPS_CHALLENGE = 'token-for-test';
    const res = await challengeGet();
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('token-for-test');
    if (prev === undefined) delete process.env.OPENAI_APPS_CHALLENGE;
    else process.env.OPENAI_APPS_CHALLENGE = prev;
  });

  it('server.json points com.paidbybots/directory at /mcp/directory', () => {
    expect(serverJson.name).toBe('com.paidbybots/directory');
    expect(serverJson.remotes[0].url).toBe('https://paidbybots.com/mcp/directory');
    expect(DIRECTORY_TOOLS).toHaveLength(6);
  });
});
