import http from 'node:http';
import net from 'node:net';
import dns from 'node:dns/promises';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { probeX402Endpoint } from '@/lib/x402-probe';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';
import { isBlockedIp } from '@/lib/health-ssrf';
import { callDirectoryTool, DIRECTORY_TOOLS } from '@/lib/mcp-directory';
import { POST } from '@/app/mcp/directory/route';

jest.mock('@/lib/db', () => ({ prisma: {} }));
jest.mock('@/lib/access-log', () => ({ logRequest: jest.fn(async () => undefined) }));

const PUBLIC_IP = '93.184.216.34';
const PAY_TO = '0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2';
const challenge = {
  x402Version: 2,
  accepts: [{ scheme: 'exact', network: 'eip155:56', amount: '10000000000000000', asset: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', payTo: PAY_TO }],
};

type LookupCallbackHolder = (h: string, o: unknown, cb: (e: Error | null, a: string | Array<{ address: string }>) => void) => void;

type Listener = { server: http.Server; port: number; hits: string[] };

function listen(kind: string, handler: http.RequestListener): Promise<Listener> {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(kind + ' ' + req.method + ' ' + req.url);
    handler(req, res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as net.AddressInfo).port, hits }));
  });
}

let front: Listener;
let internal: Listener;
let redirectTo: string;
let mode: 'redirect' | 'public-redirect' | 'post-redirect' | 'published-redirect';
let dnsMap: Record<string, string>;
let connections: string[];
let connectSpy: jest.SpyInstance;
const lookup = dns.lookup as unknown as jest.Mock;

beforeAll(async () => {
  internal = await listen('internal', (_req, res) => {
    res.writeHead(402, { 'content-type': 'application/json' });
    res.end(JSON.stringify(challenge));
  });
  front = await listen('front', (req, res) => {
    if (req.url === '/quote' && mode === 'redirect') {
      res.writeHead(302, { Location: redirectTo });
      res.end();
      return;
    }
    if (req.url === '/quote' && mode === 'public-redirect') {
      res.writeHead(302, { Location: '/final' });
      res.end();
      return;
    }
    if (req.url === '/final') {
      res.writeHead(402, {
        'content-type': 'application/json',
        'payment-required': Buffer.from(JSON.stringify(challenge)).toString('base64'),
      });
      res.end(JSON.stringify(challenge));
      return;
    }
    if (req.url === '/quote' && mode === 'post-redirect') {
      if (req.method === 'GET') {
        res.writeHead(405);
        res.end();
      } else {
        res.writeHead(307, { Location: redirectTo });
        res.end();
      }
      return;
    }
    if (req.url === '/quote' && mode === 'published-redirect' && req.method === 'POST' && req.headers['x-test'] === '1') {
      res.writeHead(307, { Location: redirectTo });
      res.end();
      return;
    }
    if (req.url === '/.well-known/x402.json' && mode === 'published-redirect') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        url: 'http://listed.example:' + front.port + '/quote',
        unpaid_probe: { method: 'POST', body: { q: 1 }, headers: { 'x-test': '1' } },
      }));
      return;
    }
    res.writeHead(405);
    res.end();
  });
});

afterAll(async () => {
  for (const l of [front, internal]) {
    l.server.closeAllConnections();
    await new Promise<void>((resolve) => l.server.close(() => resolve()));
  }
});

beforeEach(() => {
  front.hits.length = 0;
  internal.hits.length = 0;
  connections = [];
  mode = 'redirect';
  redirectTo = 'http://127.0.0.1:' + internal.port + '/secret';
  dnsMap = { 'listed.example': PUBLIC_IP, 'internal.example': '127.0.0.1' };

  lookup.mockImplementation(async (hostname: string, options?: { all?: boolean }) => {
    const address = dnsMap[hostname] ?? PUBLIC_IP;
    return options?.all ? [{ address, family: 4 }] : { address, family: 4 };
  });

  const original = net.Socket.prototype.connect;
  connectSpy = jest.spyOn(net.Socket.prototype, 'connect').mockImplementation(function (this: net.Socket, ...args: unknown[]) {
    const first = args[0] as Record<string, unknown> | unknown[];
    let opts: Record<string, unknown> | null = null;
    if (Array.isArray(first)) opts = first[0] as Record<string, unknown>;
    else if (first && typeof first === 'object') opts = first as Record<string, unknown>;

    // Only instrument sockets created by the probe's HTTP agent, identified by the pinned lookup.
    if (opts && typeof opts.lookup === 'function') {
      const host = String(opts.host ?? opts.hostname ?? '');
      const port = Number(opts.port);
      const finish = (address: string) => {
        connections.push(address + ':' + port);
        const target = address === PUBLIC_IP ? front.port : internal.port;
        (original as (options: net.TcpNetConnectOpts) => net.Socket).call(this, { host: '127.0.0.1', port: target });
      };
      if (net.isIP(host)) {
        finish(host);
      } else {
        const pinned = opts.lookup as LookupCallbackHolder;
        pinned(host, { all: false }, (_e, a) => finish(Array.isArray(a) ? a[0].address : a));
      }
      return this;
    }
    return original.apply(this, args as unknown as Parameters<net.Socket['connect']>);
  } as typeof net.Socket.prototype.connect);
});

afterEach(() => {
  connectSpy.mockRestore();
  lookup.mockImplementation(async (_hostname: string, options?: { all?: boolean }) =>
    options?.all ? [{ address: PUBLIC_IP, family: 4 }] : { address: PUBLIC_IP, family: 4 }
  );
});

const frontUrl = () => 'http://listed.example:' + front.port + '/quote';

describe('probe redirect and DNS protection', () => {
  it.each([
    ['127.0.0.1', () => 'http://127.0.0.1:' + internal.port + '/secret'],
    ['169.254.169.254', () => 'http://169.254.169.254:' + internal.port + '/latest/meta-data/'],
    ['IPv6 unique local', () => 'http://[fd00::1]:' + internal.port + '/secret'],
    ['IPv6 link local', () => 'http://[fe80::1]:' + internal.port + '/secret'],
    ['IPv4-mapped loopback', () => 'http://[::ffff:127.0.0.1]:' + internal.port + '/secret'],
    ['hostname resolving to loopback', () => 'http://internal.example:' + internal.port + '/secret'],
  ])('refuses a public host 302 to %s without contacting it', async (_label, target) => {
    redirectTo = target();
    const result = await probeX402Endpoint(frontUrl());
    expect(result.success).toBe(false);
    expect(result.failureClass).toBe('private_url');
    expect(front.hits).toEqual(['front GET /quote']);
    expect(internal.hits).toEqual([]);
  });

  it('refuses a POST redirect to an internal host', async () => {
    mode = 'post-redirect';
    const result = await probeX402Endpoint(frontUrl());
    expect(result.failureClass).toBe('private_url');
    expect(front.hits).toContain('front POST /quote');
    expect(internal.hits).toEqual([]);
  });

  it('refuses a published unpaid-probe POST redirect to the metadata address', async () => {
    mode = 'published-redirect';
    redirectTo = 'http://169.254.169.254:' + internal.port + '/latest/meta-data/';
    const result = await probeX402Endpoint(frontUrl());
    expect(front.hits).toContain('front GET /.well-known/x402.json');
    expect(front.hits.filter((hit) => hit === 'front POST /quote')).toHaveLength(2);
    expect(result.failureClass).toBe('private_url');
    expect(internal.hits).toEqual([]);
  });

  it('refuses an initial hostname that resolves to a private address', async () => {
    dnsMap['listed.example'] = '169.254.169.254';
    const result = await probeX402Endpoint(frontUrl());
    expect(result.failureClass).toBe('private_url');
    expect(connections).toEqual([]);
  });

  it('connects to the checked address even if DNS later rebinds', async () => {
    mode = 'public-redirect';
    let calls = 0;
    lookup.mockImplementation(async (_hostname: string, options?: { all?: boolean }) => {
      calls += 1;
      const address = calls <= 2 ? PUBLIC_IP : '127.0.0.1';
      return options?.all ? [{ address, family: 4 }] : { address, family: 4 };
    });
    const result = await probeX402Endpoint(frontUrl());
    expect(result.success).toBe(true);
    expect(connections.every((c) => c.startsWith(PUBLIC_IP + ':'))).toBe(true);
  });

  it('follows a redirect to another public path and captures the raw header', async () => {
    mode = 'public-redirect';
    const result = await probeX402Endpoint(frontUrl());
    expect(result.success).toBe(true);
    expect(front.hits).toEqual(['front GET /quote', 'front GET /final']);
    expect(result.rawChallenge?.payment_required).toBe(Buffer.from(JSON.stringify(challenge)).toString('base64'));
    expect(result.rawChallenge?.truncated).toBe(false);
  });

  it('get_quote returns an error for a listing that redirects internally', async () => {
    (prisma as unknown as Record<string, unknown>).listing = {
      findUnique: jest.fn(async () => ({ endpointUrl: frontUrl() })),
    };
    const result = await callDirectoryTool('get_quote', { url: frontUrl() });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ paid: false, quote_available: false, accepts: [] });
    expect(internal.hits).toEqual([]);
  });

  it('follows the MCP fallback safely', async () => {
    const result = await probeX402Endpoint('http://listed.example:' + front.port + '/mcp');
    // The front listener answers 405 for /mcp; no internal request may occur.
    expect(result.success).toBe(false);
    expect(internal.hits).toEqual([]);
  });
});

describe('IPv6 literal blocking', () => {
  it.each([
    'http://[fd00::1]/',
    'http://[fc00::1]/',
    'http://[fe80::1]/',
    'http://[febf::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:169.254.169.254]/',
    'http://[::ffff:7f00:1]/',
    'http://[::ffff:10.0.0.1]/',
    'http://[::1]/',
    'http://[::]/',
  ])('blocks %s', (url) => {
    expect(isPrivateOrLocalUrl(url)).toBe(true);
  });

  it('blocks equivalent DNS answers and allows public IPv6', () => {
    expect(isBlockedIp('::ffff:7f00:1')).toBe(true);
    expect(isBlockedIp('::ffff:a9fe:a9fe')).toBe(true);
    expect(isPrivateOrLocalUrl('http://[2606:4700:4700::1111]/')).toBe(false);
    expect(isBlockedIp('2606:4700:4700::1111')).toBe(false);
  });
});

function post(body: unknown) {
  return POST(new NextRequest('http://localhost/mcp/directory', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }));
}

describe('directory limits and error schemas', () => {
  beforeEach(() => {
    (prisma as unknown as Record<string, unknown>).listing = {
      findUnique: jest.fn(async () => ({ endpointUrl: frontUrl() })),
    };
  });

  it('rejects a batch of more than 10 before executing any request', async () => {
    const batch = Array.from({ length: 11 }, (_, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' }));
    const res = await post(batch);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe(-32600);
    const ok = await post(batch.slice(0, 10));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toHaveLength(10);
  });

  it('rejects more than 3 probe calls in one directory request', async () => {
    const batch = Array.from({ length: 4 }, (_, i) => ({
      jsonrpc: '2.0',
      id: i,
      method: 'tools/call',
      params: i === 3
        ? { name: 'seller_health', arguments: { domain: 'listed.example' } }
        : { name: 'get_quote', arguments: { url: frontUrl() } },
    }));
    const res = await post(batch);
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toContain('at most 3');
    expect(front.hits).toEqual([]);
  });

  it.each([
    [{ url: 'http://127.0.0.1/' }],
    [{}],
    [{ url: 'https://example.com/x' }],
  ])('get_quote error result satisfies its output schema: %j', async (args) => {
    (prisma as unknown as Record<string, unknown>).listing = { findUnique: jest.fn(async () => null) };
    const result = await callDirectoryTool('get_quote', args);
    expect(result.isError).toBe(true);
    const schema = DIRECTORY_TOOLS.find((t) => t.name === 'get_quote')?.outputSchema;
    expect(schema?.anyOf.some((branch) => branch.required.every((key) => key in (result.structuredContent ?? {})))).toBe(true);
    expect(result.structuredContent).toMatchObject({ paid: false, quote_available: false, status: 'error', accepts: [] });
    expect(typeof result.structuredContent?.url).toBe('string');
  });
});

