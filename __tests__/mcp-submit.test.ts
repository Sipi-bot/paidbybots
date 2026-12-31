jest.mock('@/lib/db', () => ({ prisma: {} }));
jest.mock('@/lib/access-log', () => ({ logRequest: jest.fn(async () => undefined) }));

import { prisma } from '@/lib/db';
import { callSubmitTool, SUBMIT_TOOL_NAMES } from '@/lib/mcp-submit';
import { POST as submitPost, GET as submitGet, OPTIONS as submitOptions } from '@/app/api/mcp/route';
import { NextRequest } from 'next/server';

const db = prisma as unknown as Record<string, any>;

const queuedListing = {
  id: 'lst_new',
  endpointUrl: 'https://agent.example/api',
  name: 'Demo Agent API',
  verified402: false,
  checkStatus: 'not_probed',
  claimed: false,
  claimMethod: null,
  submittedAt: new Date('2026-12-31T10:00:00Z'),
};

beforeEach(() => {
  db.listing = {
    findUnique: jest.fn(async ({ where }: { where: { endpointUrl?: string; id?: string } }) => {
      if (where.id) return where.id === 'lst_new' ? queuedListing : null;
      return where.endpointUrl === queuedListing.endpointUrl ? queuedListing : null;
    }),
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...queuedListing, ...data })),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...queuedListing, ...data })),
    count: jest.fn(async () => 3),
    groupBy: jest.fn(async () => [
      { category: 'compliance', _count: { _all: 12 } },
      { category: 'search', _count: { _all: 5 } },
    ]),
  };
  db.claimToken = {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'tok1', ...data })),
    findUnique: jest.fn(async () => null),
    deleteMany: jest.fn(async () => ({ count: 1 })),
  };
  db.claimHistory = { create: jest.fn(async () => ({})) };
});

function rpc(body: unknown) {
  return new NextRequest('http://localhost/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify(body),
  });
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = await submitPost(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }));
  return { status: res.status, json: await res.json(), headers: res.headers };
}

describe('api/mcp JSON-RPC shape', () => {
  it('initialize returns protocol version and listing serverInfo', async () => {
    const res = await submitPost(rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.result.protocolVersion).toBe('2025-03-26');
    expect(json.result.serverInfo).toEqual({
      name: 'com.paidbybots/listing',
      title: 'PaidByBots listing submission',
      version: '1.0.0',
      websiteUrl: 'https://paidbybots.com',
    });
    expect(json.result.capabilities.tools).toEqual({ listChanged: false });
  });

  it('notifications/initialized returns 202 with no body', async () => {
    const res = await submitPost(rpc({ jsonrpc: '2.0', method: 'notifications/initialized' }));
    expect(res.status).toBe(202);
    await expect(res.text()).resolves.toBe('');
  });

  it('ping returns an empty result', async () => {
    const res = await submitPost(rpc({ jsonrpc: '2.0', id: 7, method: 'ping' }));
    const json = await res.json();
    expect(json.id).toBe(7);
    expect(json.result).toEqual({});
  });

  it('tools/list returns exactly the 6 submission tools with schemas', async () => {
    const res = await submitPost(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
    const json = await res.json();
    const tools = json.result.tools as Array<{ name: string; inputSchema: { additionalProperties?: boolean }; outputSchema: { type: string } }>;
    expect(tools.map((t) => t.name)).toEqual([
      'submit_listing',
      'listing_status',
      'verify_ownership',
      'get_badge',
      'check_badge',
      'get_catalog_stats',
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(tool.outputSchema.type).toBe('object');
    }
    expect(SUBMIT_TOOL_NAMES).toHaveLength(6);
  });

  it('unknown tool is a -32602 error naming the valid tools', async () => {
    const { json } = await call('search_apis');
    expect(json.error.code).toBe(-32602);
    expect(json.error.message).toContain('submit_listing');
  });

  it('invalid arguments object is a -32602 error', async () => {
    const res = await submitPost(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'submit_listing', arguments: 'nope' } }));
    const json = await res.json();
    expect(json.error.code).toBe(-32602);
  });

  it('unknown tool is -32602; unknown method is -32601; malformed JSON-RPC is -32600', async () => {
    const { json } = await call('search_apis', {});
    expect(json.error.code).toBe(-32602);
    const res = await submitPost(rpc({ jsonrpc: '2.0', id: 1, method: 'resources/list' }));
    expect((await res.json()).error.code).toBe(-32601);
    const res2 = await submitPost(rpc({ id: 1 }));
    expect((await res2.json()).error.code).toBe(-32600);
  });

  it('rejects a batch over the limit and non-JSON bodies', async () => {
    const batch = Array.from({ length: 11 }, () => ({ jsonrpc: '2.0', id: 1, method: 'ping' }));
    const res = await submitPost(rpc(batch));
    expect((await res.json()).error.code).toBe(-32600);
    const bad = new NextRequest('http://localhost/api/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: 'not json',
    });
    expect((await (await submitPost(bad)).json()).error.code).toBe(-32700);
  });
});

describe('api/mcp tools', () => {
  it('submit_listing creates a draft and returns id plus verification note', async () => {
    db.listing.findUnique = jest.fn(async () => null);
    const { json } = await call('submit_listing', {
      name: 'Demo Agent API',
      website_url: 'https://agent.example/api',
      tagline: 'Demo agent API',
      description: 'Does demo things',
      categories: ['agents', 'search'],
      pricing: 'free',
      maker_name: 'Demo Maker',
      maker_email: 'maker@example.com',
    });
    const result = json.result;
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent.queued).toBe(true);
    expect(result.structuredContent.id).toBe('lst_new');
    expect(result.structuredContent.verification_required).toMatch(/verify_ownership/);
    expect(result.structuredContent.queue.position).toBe(4);
    const created = db.listing.create.mock.calls[0][0].data;
    expect(created.endpointUrl).toBe('https://agent.example/api');
    expect(created.category).toBe('agents');
    expect(created.sellerContact).toBe('Demo Maker <maker@example.com>');
    expect(created.source).toBe('seller_submission');
    expect(created.payTo).toBeNull();
    expect(JSON.stringify(created)).not.toMatch(/0x[0-9a-fA-F]{6,}/);
  });

  it('submit_listing rejects an already listed endpoint', async () => {
    db.listing.findUnique = jest.fn(async () => ({ ...queuedListing, verified402: true }));
    const { json } = await call('submit_listing', {
      name: 'Demo',
      website_url: 'https://agent.example/api',
      categories: ['agents'],
    });
    expect(json.result.isError).toBe(true);
    expect(json.result.structuredContent.listed).toBe(true);
  });

  it('submit_listing validates the URL and argument names', async () => {
    const { json } = await call('submit_listing', { name: 'x', website_url: 'ftp://x', categories: ['a'] });
    expect(json.result.isError).toBe(true);
    expect(json.result.structuredContent.error).toMatch(/public http/);
    const { json: badArg } = await call('submit_listing', { name: 'x', website_url: 'https://a.example', categories: ['a'], pricingUsd: 1 });
    expect(badArg.result.structuredContent.error).toMatch(/Unknown argument "pricingUsd"/);
  });

  it('listing_status reports queued state, week and queue position', async () => {
    db.listing.findUnique = jest.fn(async ({ where }: { where: { endpointUrl?: string } }) =>
      where.endpointUrl === queuedListing.endpointUrl ? queuedListing : null
    );
    const { json } = await call('listing_status', { website_url: 'https://agent.example/api' });
    const payload = json.result.structuredContent;
    expect(payload.state).toBe('queued');
    expect(payload.id).toBe('lst_new');
    expect(payload.week).toBe('2026-W53');
    expect(payload.queue.position).toBe(4);
  });

  it('listing_status resolves by id and reports draft state', async () => {
    db.listing.findUnique = jest.fn(async ({ where }: { where: { id?: string } }) =>
      where.id === 'lst_new' ? { ...queuedListing, checkStatus: 'invalid' } : null
    );
    const { json } = await call('listing_status', { id: 'lst_new' });
    expect(json.result.structuredContent.state).toBe('draft');
  });

  it('verify_ownership with meta_tag explains the supported proof methods', async () => {
    const { json } = await call('verify_ownership', { website_url: 'https://agent.example/api', method: 'meta_tag' });
    expect(json.result.isError).toBe(true);
    expect(json.result.structuredContent.error).toMatch(/must be one of: well_known_file, dns_txt, eip191_signature/);
  });

  it('verify_ownership without a token issues a claim token and instructions', async () => {
    const { json } = await call('verify_ownership', { id: 'lst_new', method: 'dns_txt' });
    const payload = json.result.structuredContent;
    expect(payload.verified).toBe(false);
    expect(typeof payload.token).toBe('string');
    expect(payload.token.length).toBeGreaterThanOrEqual(32);
    expect(payload.instructions).toBeDefined();
    expect(db.claimToken.create).toHaveBeenCalled();
  });

  it('verify_ownership with dns_txt marks the listing claimed on a valid record', async () => {
    const token = 'a'.repeat(32);
    db.claimToken.findUnique = jest.fn(async ({ where }: { where: { token: string } }) =>
      where.token === token ? { id: 'tok1', listingId: 'lst_new', token, expiresAt: new Date(Date.now() + 60_000) } : null
    );
    db.listing.update = jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...queuedListing, ...data }));
    const result = await callSubmitTool('verify_ownership', { id: 'lst_new', method: 'dns_txt', token }, { resolveTxt: async () => [[`paidbybots-claim=${token}`]] });
    const payload = result.structuredContent as Record<string, unknown>;
    expect(result.isError).toBeUndefined();
    expect(payload.verified).toBe(true);
    expect(payload.claimed).toBe(true);
    expect(db.listing.update).toHaveBeenCalled();
  });

  it('verify_ownership fails cleanly when the proof does not match', async () => {
    const token = 'a'.repeat(32);
    db.claimToken.findUnique = jest.fn(async () => ({ id: 'tok1', listingId: 'lst_new', token, expiresAt: new Date(Date.now() + 60_000) }));
    const { json } = await call('verify_ownership', { id: 'lst_new', method: 'dns_txt', token });
    expect(json.result.isError).toBe(true);
    expect(json.result.structuredContent.error).toMatch(/DNS TXT/);
  });

  it('get_badge returns the badge snippet for the domain', async () => {
    const { json } = await call('get_badge', { website_url: 'https://agent.example/api' });
    const payload = json.result.structuredContent;
    expect(payload.domain).toBe('agent.example');
    expect(payload.status).toBe('listed');
    expect(payload.snippet).toContain('/badge/agent.example.svg');
  });

  it('check_badge detects the badge marker in the page HTML', async () => {
    const html = '<html><body><a href="https://paidbybots.com/listing/lst_new"><img src="https://paidbybots.com/badge/agent.example.svg"></a></body></html>';
    const result = await callSubmitTool('check_badge', { website_url: 'https://agent.example' }, {
      fetchImpl: (async () => new Response(html, { status: 200 })) as unknown as typeof fetch,
    });
    const payload = result.structuredContent as Record<string, unknown>;
    expect(payload.found).toBe(true);
    expect((payload.markers_checked as string[])[0]).toContain('/badge/agent.example.svg');
  });

  it('check_badge refuses private hosts', async () => {
    const { json } = await call('check_badge', { website_url: 'http://localhost:3000' });
    expect(json.result.isError).toBe(true);
  });

  it('get_catalog_stats returns totals, per-category counts, queue and week', async () => {
    db.accessLog = { findMany: jest.fn(async () => []) };
    const { json } = await call('get_catalog_stats');
    const payload = json.result.structuredContent;
    expect(payload.by_category).toEqual([
      { category: 'compliance', live: 12 },
      { category: 'search', live: 5 },
    ]);
    expect(payload.free_queue).toBe(3);
    expect(payload.current_week).toMatch(/^\d{4}-W\d{2}$/);
    expect(typeof payload.generated_at).toBe('string');
    expect(payload.totals).toBeDefined();
  });
});

describe('api/mcp transport endpoints', () => {
  it('GET returns an info doc naming the tools and the /api/mcp endpoint', async () => {
    const res = await submitGet();
    const json = await res.json();
    expect(json.endpoint).toContain('/api/mcp');
    expect(json.transport).toBe('streamable-http');
    expect(json.tools).toEqual(SUBMIT_TOOL_NAMES);
  });

  it('OPTIONS returns CORS preflight headers', async () => {
    const res = await submitOptions();
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('access-control-allow-headers')).toMatch(/Mcp-Session-Id/);
  });

  it('a batch returns one JSON-RPC object per non-notification message', async () => {
    const res = await submitPost(rpc([
      { jsonrpc: '2.0', id: 1, method: 'ping' },
      { jsonrpc: '2.0', id: 2, method: 'initialize', params: {} },
    ]));
    const json = await res.json();
    expect(json).toHaveLength(2);
    expect(json[0].id).toBe(1);
    expect(json[1].id).toBe(2);
  });
});
