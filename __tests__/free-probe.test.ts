import MockAdapter from 'axios-mock-adapter';
import axios from 'axios';
import { probeFreeApi, probeFreeMcp } from '@/lib/free-probe';

describe('free probes', () => {
  let mock: MockAdapter;

  beforeEach(() => {
    mock = new MockAdapter(axios);
  });

  afterEach(() => {
    mock.restore();
  });

  it('marks an MCP server live when initialize returns serverInfo', async () => {
    mock.onPost('https://mcp.example/mcp').reply(200, {
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-03-26',
        serverInfo: { name: 'demo-mcp', version: '1.0.0' },
      },
    });
    const result = await probeFreeMcp('https://mcp.example/mcp');
    expect(result.success).toBe(true);
    expect(result.status).toBe('live_free');
    expect(result.message).toMatch(/demo-mcp/);
  });

  it('does not treat an MCP 402 as a free listing', async () => {
    mock.onPost('https://mcp.example/paid').reply(402, { error: 'pay' });
    const result = await probeFreeMcp('https://mcp.example/paid');
    expect(result.success).toBe(false);
    expect(result.status).toBe('invalid');
  });

  it('marks a free API live on 2xx or JSON 4xx validation', async () => {
    mock.onPost('https://api.example/ok').reply(200, { ok: true });
    mock.onPost('https://api.example/validate').reply(422, { error: 'hts_code is required' }, { 'content-type': 'application/json' });
    mock.onGet('https://api.example/missing').reply(404, 'not found');

    await expect(probeFreeApi('https://api.example/ok', 'POST')).resolves.toMatchObject({
      success: true,
      status: 'live_free',
    });
    await expect(probeFreeApi('https://api.example/validate', 'POST')).resolves.toMatchObject({
      success: true,
      status: 'live_free',
    });
    await expect(probeFreeApi('https://api.example/missing', 'GET')).resolves.toMatchObject({
      success: false,
      status: 'invalid',
    });
  });

  it('rejects private URLs', async () => {
    await expect(probeFreeMcp('http://127.0.0.1/mcp')).resolves.toMatchObject({
      success: false,
      status: 'invalid',
    });
  });
});
