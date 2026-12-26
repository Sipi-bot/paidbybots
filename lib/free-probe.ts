import axios from 'axios';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';
import { isFreeListingKind, type FreeListingKind } from '@/lib/listing-kind';

export type FreeProbeStatus = 'live_free' | 'invalid' | 'error';

export type FreeProbeResult = {
  success: boolean;
  status: FreeProbeStatus;
  message: string;
  httpStatus?: number;
  methodUsed?: 'GET' | 'POST';
};

const PROBE_HEADERS = {
  'User-Agent': 'PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)',
  Accept: 'application/json, text/event-stream, */*',
};

function jsonRpcResult(body: unknown): Record<string, unknown> | null {
  if (!body) return null;
  if (typeof body === 'string') {
    const dataLine = body
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('data:'));
    const raw = dataLine ? dataLine.slice(5).trim() : body.trim();
    try {
      return jsonRpcResult(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  if (typeof body !== 'object' || Array.isArray(body)) return null;
  const record = body as { result?: unknown };
  if (!record.result || typeof record.result !== 'object' || Array.isArray(record.result)) return null;
  return record.result as Record<string, unknown>;
}

function hasServerInfo(result: Record<string, unknown> | null): boolean {
  if (!result) return false;
  const info = result.serverInfo;
  return Boolean(info && typeof info === 'object' && !Array.isArray(info));
}

function looksLikeJson(data: unknown, contentType: unknown): boolean {
  if (typeof contentType === 'string' && contentType.toLowerCase().includes('json')) return true;
  return Boolean(data && typeof data === 'object');
}

function documentedMethod(method: string | null | undefined): 'GET' | 'POST' {
  return method?.toUpperCase() === 'POST' ? 'POST' : 'GET';
}

async function request(method: 'GET' | 'POST', url: string, data?: unknown) {
  return axios({
    method,
    url,
    data,
    validateStatus: () => true,
    timeout: 10000,
    maxContentLength: 1024 * 1024,
    maxBodyLength: 1024 * 1024,
    maxRedirects: 5,
    headers: {
      ...PROBE_HEADERS,
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
  });
}

function transportError(error: unknown): FreeProbeResult {
  if (axios.isAxiosError(error)) {
    if (error.code === 'ECONNABORTED') {
      return { success: false, status: 'error', message: 'Request timeout (10s)' };
    }
    if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
      return { success: false, status: 'error', message: 'Could not connect to endpoint' };
    }
  }
  return {
    success: false,
    status: 'error',
    message: error instanceof Error ? error.message : 'Unknown error occurred',
  };
}

export async function probeFreeMcp(url: string): Promise<FreeProbeResult> {
  if (isPrivateOrLocalUrl(url)) {
    return { success: false, status: 'invalid', message: 'URL targets private or local network (not allowed)' };
  }
  try {
    const response = await request('POST', url, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'PaidByBotsProbe', version: '1.0' },
      },
    });
    if (response.status === 402) {
      return {
        success: false,
        status: 'invalid',
        message: 'MCP initialize returned HTTP 402. List this as an x402 endpoint instead of a free MCP server.',
        httpStatus: 402,
        methodUsed: 'POST',
      };
    }
    const result = jsonRpcResult(response.data);
    if (response.status >= 200 && response.status < 300 && hasServerInfo(result)) {
      const name = typeof (result?.serverInfo as { name?: unknown } | undefined)?.name === 'string'
        ? (result?.serverInfo as { name: string }).name
        : 'MCP server';
      return {
        success: true,
        status: 'live_free',
        message: `Live free MCP server (${name})`,
        httpStatus: response.status,
        methodUsed: 'POST',
      };
    }
    return {
      success: false,
      status: 'invalid',
      message: `MCP initialize did not return JSON-RPC serverInfo (HTTP ${response.status})`,
      httpStatus: response.status,
      methodUsed: 'POST',
    };
  } catch (error) {
    return transportError(error);
  }
}

export async function probeFreeApi(url: string, method: string | null | undefined): Promise<FreeProbeResult> {
  if (isPrivateOrLocalUrl(url)) {
    return { success: false, status: 'invalid', message: 'URL targets private or local network (not allowed)' };
  }
  const verb = documentedMethod(method);
  try {
    const response = await request(verb, url, verb === 'POST' ? {} : undefined);
    if (response.status === 402) {
      return {
        success: false,
        status: 'invalid',
        message: 'Documented method returned HTTP 402. List this as an x402 endpoint instead of a free API.',
        httpStatus: 402,
        methodUsed: verb,
      };
    }
    if (response.status >= 200 && response.status < 300) {
      return {
        success: true,
        status: 'live_free',
        message: `Live free API (${verb} ${response.status})`,
        httpStatus: response.status,
        methodUsed: verb,
      };
    }
    if (response.status >= 400 && response.status < 500 && looksLikeJson(response.data, response.headers['content-type'])) {
      return {
        success: true,
        status: 'live_free',
        message: `Live free API (${verb} ${response.status} JSON validation)`,
        httpStatus: response.status,
        methodUsed: verb,
      };
    }
    return {
      success: false,
      status: 'invalid',
      message: `Expected a 2xx response or a JSON 4xx validation error, got HTTP ${response.status}`,
      httpStatus: response.status,
      methodUsed: verb,
    };
  } catch (error) {
    return transportError(error);
  }
}

export async function probeFreeListing(listing: {
  endpointUrl: string;
  listingKind?: string | null;
  method?: string | null;
}): Promise<FreeProbeResult> {
  const kind: FreeListingKind | null = isFreeListingKind(listing.listingKind) ? listing.listingKind : null;
  if (kind === 'mcp_free') return probeFreeMcp(listing.endpointUrl);
  if (kind === 'api_free') return probeFreeApi(listing.endpointUrl, listing.method);
  return { success: false, status: 'invalid', message: 'Listing is not a free MCP server or free API' };
}
