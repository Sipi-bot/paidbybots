import MockAdapter from 'axios-mock-adapter';
import axios from 'axios';
import { probeX402Endpoint } from '@/lib/x402-probe';
import { minimalArguments } from '@/lib/mcp-x402-probe';
import vimplement from './fixtures/vimplement-mcp-tools-call.json';

const PAY_TO = '0xb7101421A2275B6C6c19F4bB4513c348337bBdfa';
const MCP_URL = 'https://vimplement-tools.pages.dev/api/x402/mcp';

function paymentHeader(challenge: unknown = vimplement.paymentRequired): string {
  return Buffer.from(JSON.stringify(challenge)).toString('base64');
}

function rpcMethod(config: { data?: unknown }): string | null {
  const raw = config.data;
  const body = typeof raw === 'string' ? JSON.parse(raw) as { method?: unknown } : raw as { method?: unknown } | undefined;
  return typeof body?.method === 'string' ? body.method : null;
}

function assertNoPayment(config: { headers?: Record<string, unknown> }) {
  const headers = config.headers ?? {};
  const names = Object.keys(headers).map((key) => key.toLowerCase());
  expect(names).not.toContain('payment-signature');
  expect(names).not.toContain('x-payment');
  const data = typeof (config as { data?: unknown }).data === 'string'
    ? (config as { data: string }).data
    : JSON.stringify((config as { data?: unknown }).data ?? {});
  expect(data).not.toMatch(/x402\/payment"/);
  expect(data).not.toContain('PAYMENT-SIGNATURE');
}

describe('MCP JSON-RPC x402 probe', () => {
  let mock: MockAdapter;

  beforeEach(() => {
    mock = new MockAdapter(axios);
  });

  afterEach(() => {
    mock.restore();
  });

  function stubPlainMiss(url: string) {
    mock.onGet(url).reply(200, { ok: true, name: 'mcp' });
    mock.onPost(url).reply((config) => {
      assertNoPayment(config);
      const method = rpcMethod(config);
      if (!method) return [400, { error: 'JSON-RPC required' }];
      return [500, { error: `unexpected ${method}` }];
    });
  }

  it('builds minimal tools/call arguments from required schema fields', () => {
    expect(minimalArguments(vimplement.toolsList.result.tools[0].inputSchema)).toEqual({ company: 'probe' });
  });

  it('accepts a Vimplement-style HTTP 200 tools/call with header and _meta', async () => {
    mock.onGet(MCP_URL).reply(200, { ok: true, name: 'vimplement-x402-mcp' }, { 'mcp-protocol-version': '2025-11-25' });
    mock.onPost(MCP_URL).reply((config) => {
      assertNoPayment(config);
      const method = rpcMethod(config);
      if (!method) return [400, { error: 'JSON-RPC required' }];
      if (method === 'tools/list') return [200, vimplement.toolsList];
      if (method === 'tools/call') {
        const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
        expect(body.params).toEqual({ name: 'ats_career_jobs', arguments: { company: 'probe' } });
        return [200, vimplement.toolsCall, { 'payment-required': paymentHeader() }];
      }
      return [400, { error: method }];
    });

    const result = await probeX402Endpoint(MCP_URL);
    expect(result.success).toBe(true);
    expect(result.status).toBe('valid');
    expect(result.methodUsed).toBe('mcp-jsonrpc');
    expect(result.httpStatus).toBe(200);
    expect(result.x402Version).toBe('v2');
    expect(result.paymentRequirements).toEqual({
      price: '0.005',
      priceAtomic: '5000',
      asset: 'USDC',
      network: 'eip155:8453',
      payTo: PAY_TO.toLowerCase(),
    });
  });

  it('accepts a header-only MCP challenge', async () => {
    const url = 'https://paid-mcp.example/mcp';
    mock.onGet(url).reply(200, 'ok');
    mock.onPost(url).reply((config) => {
      assertNoPayment(config);
      const method = rpcMethod(config);
      if (!method) return [400, { error: 'no rpc' }];
      if (method === 'tools/list') {
        return [200, { jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'lookup', inputSchema: { type: 'object', required: ['q'], properties: { q: { type: 'string' } } } }] } }];
      }
      if (method === 'tools/call') {
        return [200, { jsonrpc: '2.0', id: 4, result: { isError: true, content: [] } }, { 'payment-required': paymentHeader() }];
      }
      return [400, { error: method }];
    });

    const result = await probeX402Endpoint(url);
    expect(result.success).toBe(true);
    expect(result.methodUsed).toBe('mcp-jsonrpc');
    expect(result.paymentRequirements?.price).toBe('0.005');
  });

  it('accepts a _meta-only MCP challenge', async () => {
    const url = 'https://paid-mcp.example/meta';
    mock.onGet(url).reply(200, { jsonrpc: '2.0', result: {} });
    mock.onPost(url).reply((config) => {
      assertNoPayment(config);
      const method = rpcMethod(config);
      if (!method) return [200, { jsonrpc: '2.0', error: { code: -32600, message: 'Invalid Request' } }];
      if (method === 'tools/list') {
        return [200, { jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'lookup', inputSchema: { type: 'object' } }] } }];
      }
      if (method === 'tools/call') return [200, vimplement.toolsCall];
      return [400, { error: method }];
    });

    const result = await probeX402Endpoint(url, { listingKind: 'mcp' });
    expect(result.success).toBe(true);
    expect(result.methodUsed).toBe('mcp-jsonrpc');
    expect(result.paymentRequirements?.payTo).toBe(PAY_TO.toLowerCase());
  });

  it('accepts an SSE tools/call challenge', async () => {
    const url = 'https://paid-mcp.example/sse/mcp';
    mock.onGet(url).reply(200, 'ok');
    mock.onPost(url).reply((config) => {
      assertNoPayment(config);
      const method = rpcMethod(config);
      if (!method) return [400, 'no'];
      if (method === 'tools/list') {
        const sse = `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'lookup' }] } })}\n\n`;
        return [200, sse, { 'content-type': 'text/event-stream' }];
      }
      if (method === 'tools/call') {
        const sse = `event: message\ndata: ${JSON.stringify(vimplement.toolsCall)}\n\n`;
        return [200, sse, { 'content-type': 'text/event-stream', 'payment-required': paymentHeader() }];
      }
      return [400, 'no'];
    });

    const result = await probeX402Endpoint(url);
    expect(result.success).toBe(true);
    expect(result.paymentRequirements?.priceAtomic).toBe('5000');
  });

  it('initializes when the server requires a session', async () => {
    const url = 'https://session-mcp.example/mcp';
    mock.onGet(url).reply(405, 'POST only');
    mock.onPost(url).reply((config) => {
      assertNoPayment(config);
      const method = rpcMethod(config);
      const session = String(config.headers?.['Mcp-Session-Id'] ?? config.headers?.['mcp-session-id'] ?? '');
      if (!method) return [400, { error: 'no rpc' }];
      if (method === 'tools/list' && session !== 'sess-1') {
        return [400, { jsonrpc: '2.0', error: { code: -32000, message: 'Session required' } }];
      }
      if (method === 'initialize') {
        return [200, { jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-03-26', serverInfo: { name: 'session-mcp' } } }, { 'mcp-session-id': 'sess-1' }];
      }
      if (method === 'notifications/initialized') return [202, ''];
      if (method === 'tools/list') {
        return [200, { jsonrpc: '2.0', id: 3, result: { tools: [{ name: 'lookup', inputSchema: { type: 'object' } }] } }];
      }
      if (method === 'tools/call') {
        expect(session).toBe('sess-1');
        return [200, vimplement.toolsCall];
      }
      return [400, { error: method }];
    });

    const result = await probeX402Endpoint(url);
    expect(result.success).toBe(true);
    expect(result.methodUsed).toBe('mcp-jsonrpc');
  });

  it('accepts a challenge in JSON-RPC error.data', async () => {
    const url = 'https://paid-mcp.example/error/mcp';
    mock.onGet(url).reply(200, 'ok');
    mock.onPost(url).reply((config) => {
      const method = rpcMethod(config);
      if (!method) return [400, 'no'];
      if (method === 'tools/list') {
        return [200, { jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'lookup' }] } }];
      }
      if (method === 'tools/call') {
        return [200, { jsonrpc: '2.0', id: 4, error: { code: -32000, message: 'Payment required', data: vimplement.paymentRequired } }];
      }
      return [400, 'no'];
    });

    const result = await probeX402Endpoint(url);
    expect(result.success).toBe(true);
    expect(result.paymentRequirements?.price).toBe('0.005');
  });

  it('tries a paid tool after a free tool and reads content text challenges', async () => {
    const url = 'https://speech.example/x402';
    mock.onGet(url).reply(406, 'MCP only');
    mock.onPost(url).reply((config) => {
      assertNoPayment(config);
      const method = rpcMethod(config);
      if (!method) return [406, 'MCP only'];
      if (method === 'tools/list') {
        return [200, { jsonrpc: '2.0', id: 2, result: { tools: [
          { name: 'pricing_info', description: 'Free pricing', inputSchema: { type: 'object' } },
          { name: 'transcribe', description: 'Pay per recording with x402 USDC', inputSchema: { type: 'object', required: ['url', 'duration_seconds'], properties: { url: { type: 'string', format: 'uri' }, duration_seconds: { type: 'number', minimum: 6, maximum: 86400 } } } },
        ] } }];
      }
      if (method === 'tools/call') {
        const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
        if (body.params.name === 'pricing_info') {
          return [200, { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: 'free' }] } }];
        }
        expect(body.params.arguments).toEqual({ url: 'https://example.com/audio.mp3', duration_seconds: 60 });
        return [200, { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: JSON.stringify(vimplement.paymentRequired) }], structuredContent: { accepts: vimplement.paymentRequired.accepts } } }];
      }
      return [400, { error: method }];
    });

    const result = await probeX402Endpoint(url, { listingKind: 'mcp' });
    expect(result.success).toBe(true);
    expect(result.methodUsed).toBe('mcp-jsonrpc');
    expect(result.paymentRequirements?.price).toBe('0.005');
    expect(result.x402Version).toBe('v2');
  });

  it('fails closed when tools/call returns HTTP 200 without a challenge', async () => {
    const url = 'https://free-tools.example/mcp';
    stubPlainMiss(url);
    mock.onPost(url).reply((config) => {
      assertNoPayment(config);
      const method = rpcMethod(config);
      if (!method) return [400, { error: 'JSON-RPC required' }];
      if (method === 'tools/list') {
        return [200, { jsonrpc: '2.0', id: 2, result: { tools: [{ name: 'ping' }] } }];
      }
      if (method === 'tools/call') {
        return [200, { jsonrpc: '2.0', id: 4, result: { content: [{ type: 'text', text: 'pong' }] } }];
      }
      if (method === 'initialize') {
        return [200, { jsonrpc: '2.0', id: 1, result: { serverInfo: { name: 'free' } } }];
      }
      return [202, ''];
    });

    const result = await probeX402Endpoint(url);
    expect(result.success).toBe(false);
    expect(result.failureClass).toBe('no_402');
    expect(result.message).toContain('MCP JSON-RPC tools/call returned no x402 challenge');
  });

  it('does not treat a normal HTTP 200 API as paid MCP', async () => {
    mock.onGet('https://test-endpoint.com/api').reply(200, { data: 'OK' });
    mock.onPost('https://test-endpoint.com/api').reply(200, { data: 'OK' });
    const result = await probeX402Endpoint('https://test-endpoint.com/api');
    expect(result.success).toBe(false);
    expect(result.message).toBe('Expected HTTP 402, got 200 (tried GET and POST)');
  });

  it('keeps HTTP 402 verification unchanged', async () => {
    mock.onGet('https://test-endpoint.com/api').reply(402, {
      x402Version: '1.0',
      accepts: [{ network: 'base', asset: 'USDC', maxAmountRequired: '1000', payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0' }],
    });
    const result = await probeX402Endpoint('https://test-endpoint.com/api');
    expect(result.success).toBe(true);
    expect(result.methodUsed).toBe('GET');
    expect(result.httpStatus).toBe(402);
  });
});
