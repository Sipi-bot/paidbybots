import type { AxiosResponse } from 'axios';
import { ProbeBlockedError, ProbeBudgetError, safeProbeRequest } from '@/lib/probe-transport';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';
import {
  evaluateX402Challenge,
  paymentRequiredHeader,
  PROBE_TIMEOUT_MS,
  withTransport,
  type ProbeOptions,
  type ProbeResult,
} from '@/lib/x402-probe';

export const MCP_JSONRPC_TRANSPORT = 'mcp-jsonrpc' as const;

const MCP_PROBE_HEADERS = {
  'User-Agent': 'PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)',
  Accept: 'application/json, text/event-stream',
  'Content-Type': 'application/json',
};

type Snapshot = { status: number; data: unknown; headers: unknown } | null;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function headerValue(headers: unknown, name: string): string | undefined {
  const record = asRecord(headers);
  if (!record) return undefined;
  const direct = record[name] ?? record[name.toLowerCase()];
  if (typeof direct === 'string' && direct.trim()) return direct;
  const match = Object.entries(record).find(([key]) => key.toLowerCase() === name.toLowerCase());
  return typeof match?.[1] === 'string' && match[1].trim() ? match[1] : undefined;
}

export function parseJsonRpcPayload(data: unknown): unknown {
  if (typeof data !== 'string') return data;
  const chunks = data.split(/\r?\n\r?\n/);
  for (const chunk of chunks) {
    const dataLines = chunk
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());
    if (dataLines.length === 0) continue;
    try {
      return JSON.parse(dataLines.join(''));
    } catch {
      // Keep scanning later SSE events for a JSON-RPC payload.
    }
  }
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

export function isJsonRpcMessage(data: unknown): boolean {
  const parsed = parseJsonRpcPayload(data);
  const record = asRecord(parsed);
  return Boolean(record && record.jsonrpc === '2.0');
}

function pathLooksLikeMcp(url: string): boolean {
  try {
    return new URL(url).pathname.toLowerCase().includes('/mcp');
  } catch {
    return url.toLowerCase().includes('/mcp');
  }
}

function listingLooksLikeMcp(options?: ProbeOptions): boolean {
  const kind = options?.listingKind?.trim().toLowerCase() ?? '';
  const category = options?.category?.trim().toLowerCase() ?? '';
  return kind === 'mcp' || kind === 'mcp_free' || category === 'mcp';
}

function snapshotLooksLikeMcp(snapshot: Snapshot): boolean {
  if (!snapshot) return false;
  if (isJsonRpcMessage(snapshot.data)) return true;
  return Boolean(headerValue(snapshot.headers, 'mcp-protocol-version') || headerValue(snapshot.headers, 'mcp-session-id'));
}

export function looksLikeMcpEndpoint(url: string, snapshots: Snapshot[] = [], options?: ProbeOptions): boolean {
  if (pathLooksLikeMcp(url) || listingLooksLikeMcp(options)) return true;
  return snapshots.some((snapshot) => snapshotLooksLikeMcp(snapshot));
}

function placeholderFromSchema(schema: unknown, key = ''): unknown {
  const record = asRecord(schema);
  if (!record) return 'probe';
  if (record.default !== undefined) return record.default;
  if (record.example !== undefined) return record.example;
  if (Array.isArray(record.examples) && record.examples.length > 0) return record.examples[0];
  if (Array.isArray(record.enum) && record.enum.length > 0) return record.enum[0];
  const type = record.type;
  if (type === 'integer' || type === 'number') {
    const minimum = typeof record.minimum === 'number' ? record.minimum : undefined;
    const exclusiveMinimum = typeof record.exclusiveMinimum === 'number' ? record.exclusiveMinimum : undefined;
    const maximum = typeof record.maximum === 'number' ? record.maximum : undefined;
    let value = /duration/.test(key.toLowerCase()) ? 60 : 1;
    if (minimum !== undefined) value = Math.max(value, minimum);
    if (exclusiveMinimum !== undefined) value = Math.max(value, exclusiveMinimum + 1);
    if (maximum !== undefined) value = Math.min(value, maximum);
    return type === 'integer' ? Math.ceil(value) : value;
  }
  if (type === 'boolean') return false;
  if (type === 'array') return [];
  if (type === 'object') return minimalArguments(record);
  const format = typeof record.format === 'string' ? record.format.toLowerCase() : '';
  if (format === 'uri' || format === 'url' || /(^|_)(url|uri)$/.test(key.toLowerCase())) {
    return 'https://example.com/audio.mp3';
  }
  if (format === 'email') return 'probe@example.com';
  if (format === 'date-time') return '2026-01-01T00:00:00Z';
  if (format === 'date') return '2026-01-01';
  return 'probe';
}

export function minimalArguments(schema: unknown): Record<string, unknown> {
  const record = asRecord(schema);
  if (!record) return {};
  const properties = asRecord(record.properties) ?? {};
  const required = Array.isArray(record.required) ? record.required.filter((key): key is string => typeof key === 'string') : [];
  const args: Record<string, unknown> = {};
  for (const key of required) {
    args[key] = placeholderFromSchema(properties[key], key);
  }
  return args;
}

function jsonRpcResult(data: unknown): Record<string, unknown> | null {
  const record = asRecord(parseJsonRpcPayload(data));
  return record ? asRecord(record.result) : null;
}

function jsonRpcError(data: unknown): Record<string, unknown> | null {
  const record = asRecord(parseJsonRpcPayload(data));
  return record ? asRecord(record.error) : null;
}

function toolsFromList(data: unknown): Array<{ name: string; description?: string; inputSchema?: unknown }> {
  const result = jsonRpcResult(data);
  const tools = result && Array.isArray(result.tools) ? result.tools : [];
  const parsed: Array<{ name: string; description?: string; inputSchema?: unknown }> = [];
  for (const tool of tools) {
    const record = asRecord(tool);
    if (record && typeof record.name === 'string' && record.name.trim()) {
      parsed.push({ name: record.name, description: typeof record.description === 'string' ? record.description : undefined, inputSchema: record.inputSchema });
    }
  }
  return parsed;
}

function coerceChallenge(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    try {
      return JSON.parse(Buffer.from(value, 'base64').toString('utf-8'));
    } catch {
      return value;
    }
  }
}

function challengeBodies(data: unknown): unknown[] {
  const parsed = parseJsonRpcPayload(data);
  const bodies: unknown[] = [];
  const result = jsonRpcResult(parsed);
  const meta = result ? asRecord(result._meta) : null;
  if (meta && meta['x402/payment-required'] !== undefined) bodies.push(coerceChallenge(meta['x402/payment-required']));
  if (result?.structuredContent !== undefined) bodies.push(coerceChallenge(result.structuredContent));
  if (Array.isArray(result?.content)) {
    for (const item of result.content) {
      const record = asRecord(item);
      if (typeof record?.text === 'string') bodies.push(coerceChallenge(record.text));
    }
  }
  const error = jsonRpcError(parsed);
  if (error?.data !== undefined) bodies.push(coerceChallenge(error.data));
  if (parsed && typeof parsed === 'object') bodies.push(parsed);
  return bodies;
}

function remainingMs(deadline: number): number {
  return Math.max(0, deadline - Date.now());
}

async function mcpPost(
  url: string,
  payload: unknown,
  deadline: number,
  sessionId?: string
): Promise<AxiosResponse | null> {
  const timeout = remainingMs(deadline);
  if (timeout < 1) return null;
  return safeProbeRequest({
    method: 'POST',
    url,
    data: payload,
    validateStatus: () => true,
    timeout,
    maxContentLength: 1024 * 1024,
    maxBodyLength: 1024 * 1024,
    maxRedirects: 5,
    headers: {
      ...MCP_PROBE_HEADERS,
      'MCP-Protocol-Version': '2025-03-26',
      ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
    },
  });
}

function sessionFrom(response: AxiosResponse | null): string | undefined {
  if (!response) return undefined;
  return headerValue(response.headers, 'mcp-session-id');
}

function challengeFromCall(response: AxiosResponse): ProbeResult | null {
  const header = paymentRequiredHeader(response.headers);
  const bodies = challengeBodies(response.data);
  const candidates: Array<{ body: unknown; header?: string }> = [{ body: undefined, header }];
  for (const body of bodies) candidates.push({ body, header: undefined });
  if (header) {
    for (const body of bodies) candidates.push({ body, header });
  }

  let fallback: ProbeResult | null = null;
  let bestSuccess: ProbeResult | null = null;
  for (const candidate of candidates) {
    if (!candidate.header && candidate.body === undefined) continue;
    const evaluated = evaluateX402Challenge(candidate.body, candidate.header, MCP_JSONRPC_TRANSPORT);
    if (!evaluated.result) continue;
    const transported = withTransport(evaluated.result, {
      options: evaluated.options,
      method: MCP_JSONRPC_TRANSPORT,
      httpStatus: response.status,
    });
    if (transported.success) {
      if (transported.x402Version === 'v2') return transported;
      if (!bestSuccess) bestSuccess = transported;
    }
    if (!fallback) fallback = transported;
  }
  return bestSuccess ?? fallback;
}

async function initializeSession(url: string, deadline: number): Promise<string | undefined> {
  const init = await mcpPost(
    url,
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'PaidByBotsProbe', version: '1.0' },
      },
    },
    deadline
  );
  const sessionId = sessionFrom(init);
  await mcpPost(url, { jsonrpc: '2.0', method: 'notifications/initialized' }, deadline, sessionId);
  return sessionId;
}

/**
 * Unpaid MCP JSON-RPC probe. Never sends PAYMENT-SIGNATURE, X-PAYMENT, or x402 payment metadata.
 * Returns a verified result only when tools/call carries a valid x402 challenge.
 */
export async function probeMcpX402Endpoint(url: string): Promise<ProbeResult | null> {
  if (isPrivateOrLocalUrl(url)) return null;
  const deadline = Date.now() + PROBE_TIMEOUT_MS;
  try {
    let sessionId: string | undefined;
    let list = await mcpPost(url, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, deadline, sessionId);
    let tools = list ? toolsFromList(list.data) : [];
    if (tools.length === 0) {
      sessionId = await initializeSession(url, deadline);
      list = await mcpPost(url, { jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} }, deadline, sessionId);
      tools = list ? toolsFromList(list.data) : [];
    } else {
      sessionId = sessionFrom(list) ?? sessionId;
    }
    if (tools.length === 0) return null;
    const paidHint = /x402|pay|paid|price|usdc|transcribe|generate|search|lookup|check|run|execute/i;
    const freeHint = /^(pricing_info|get_|list_|status|health|ping)/i;
    const ordered = [...tools].sort((a, b) => {
      const score = (tool: { name: string; description?: string }) =>
        (paidHint.test(`${tool.name} ${tool.description ?? ''}`) ? 2 : 0) - (freeHint.test(tool.name) ? 2 : 0);
      return score(b) - score(a);
    });
    let fallback: ProbeResult | null = null;
    for (const [index, tool] of ordered.slice(0, 8).entries()) {
      const call = await mcpPost(
        url,
        {
          jsonrpc: '2.0',
          id: 4 + index,
          method: 'tools/call',
          params: { name: tool.name, arguments: minimalArguments(tool.inputSchema) },
        },
        deadline,
        sessionId
      );
      if (!call) break;
      const result = challengeFromCall(call);
      if (result?.success) return result;
      if (result && !fallback) fallback = result;
    }
    return fallback;
  } catch (error) {
    if (error instanceof ProbeBlockedError || error instanceof ProbeBudgetError) throw error;
    return null;
  }
}
