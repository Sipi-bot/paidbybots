import { NextRequest, NextResponse } from 'next/server';
import { logRequest } from '@/lib/access-log';
import { siteOrigin } from '@/lib/discovery-docs';
import { acceptAllowsJson, MCP_PROTOCOL_VERSION, rpcResponse, type JsonRpcId, type RpcOutcome } from '@/lib/mcp-jsonrpc';
import { mcpCorsPreflight, withMcpCors } from '@/lib/mcp-cors';
import { withProbeBudget } from '@/lib/probe-transport';
import {
  DIRECTORY_INSTRUCTIONS,
  DIRECTORY_SERVER_INFO,
  DIRECTORY_TOOL_NAMES,
  DIRECTORY_TOOLS,
  callDirectoryTool,
} from '@/lib/mcp-directory';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readId(value: unknown): JsonRpcId | undefined {
  if (value === undefined) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'number') return value;
  return undefined;
}

export async function dispatchDirectory(message: unknown): Promise<RpcOutcome> {
  const record = asRecord(message);
  if (!record || record.jsonrpc !== '2.0' || typeof record.method !== 'string') {
    return { kind: 'error', id: readId(record?.id) ?? null, code: -32600, message: 'Invalid Request', httpStatus: 200 };
  }
  const id = readId(record.id);
  if (id === undefined) return { kind: 'notification' };
  const params = asRecord(record.params) ?? {};
  const method = record.method;

  if (method === 'initialize') {
    return {
      kind: 'result',
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: DIRECTORY_SERVER_INFO,
        instructions: DIRECTORY_INSTRUCTIONS,
      },
    };
  }
  if (method === 'ping') return { kind: 'result', id, result: {} };
  if (method === 'notifications/initialized') return { kind: 'result', id, result: {} };
  if (method === 'tools/list') return { kind: 'result', id, result: { tools: DIRECTORY_TOOLS } };
  if (method === 'tools/call') {
    const name = params.name;
    if (typeof name !== 'string' || !DIRECTORY_TOOL_NAMES.includes(name)) {
      return {
        kind: 'error',
        id,
        code: -32602,
        message: 'Unknown tool' + (typeof name === 'string' ? ' "' + name + '"' : '') + '. Valid tools: ' + DIRECTORY_TOOL_NAMES.join(', ') + '.',
        httpStatus: 200,
      };
    }
    if (params.arguments !== undefined && params.arguments !== null && !asRecord(params.arguments)) {
      return { kind: 'error', id, code: -32602, message: 'Invalid params: "arguments" must be an object.', httpStatus: 200 };
    }
    const args = asRecord(params.arguments) ?? {};
    try {
      const result = await callDirectoryTool(name, args);
      return { kind: 'result', id, result };
    } catch (error) {
      console.error('directory tool failed:', error instanceof Error ? error.message : error);
      return {
        kind: 'result',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ error: 'The directory could not complete this request. Try again later.' }) }],
          structuredContent: { error: 'The directory could not complete this request. Try again later.' },
          isError: true,
        },
      };
    }
  }
  return { kind: 'error', id, code: -32601, message: 'Method not found: ' + method, httpStatus: 200 };
}

export const DIRECTORY_MAX_BATCH = 10;
export const DIRECTORY_MAX_PROBES_PER_REQUEST = 3;
export const DIRECTORY_MAX_OUTBOUND_REQUESTS = 60;

function json(status: number, body: unknown) {
  return withMcpCors(NextResponse.json(body, { status }));
}

export async function POST(request: NextRequest) {
  if (!acceptAllowsJson(request.headers.get('accept'))) {
    return json(406, {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32000, message: 'Accept must include application/json or text/event-stream' },
    });
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: body is not valid JSON' } });
  }

  const messages = Array.isArray(payload) ? payload : [payload];
  if (messages.length > DIRECTORY_MAX_BATCH) {
    return json(400, {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid Request: a batch may contain at most ' + DIRECTORY_MAX_BATCH + ' requests.' },
    });
  }
  const probes = messages.filter((message) => {
    const record = asRecord(message);
    if (!record || record.method !== 'tools/call') return false;
    const name = asRecord(record.params)?.name;
    return name === 'get_quote' || name === 'seller_health';
  }).length;
  if (probes > DIRECTORY_MAX_PROBES_PER_REQUEST) {
    return json(400, {
      jsonrpc: '2.0',
      id: null,
      error: {
        code: -32600,
        message: 'Invalid Request: at most ' + DIRECTORY_MAX_PROBES_PER_REQUEST + ' get_quote or seller_health calls are allowed per request.',
      },
    });
  }
  const outcomes: RpcOutcome[] = [];
  return withProbeBudget(DIRECTORY_MAX_OUTBOUND_REQUESTS, () => processMessages(payload, messages, outcomes, request));
}

async function processMessages(
  payload: unknown,
  messages: unknown[],
  outcomes: RpcOutcome[],
  request: NextRequest
) {
  for (const message of messages) {
    const record = asRecord(message);
    const method = record && typeof record.method === 'string' ? record.method : null;
    const params = record ? asRecord(record.params) : null;
    const toolName = method === 'tools/call' && typeof params?.name === 'string' ? params.name : null;
    await logRequest(request, { path: '/mcp/directory', channel: 'mcp', mcpTool: toolName });
    outcomes.push(await dispatchDirectory(message));
  }

  if (!Array.isArray(payload)) {
    const response = rpcResponse(outcomes[0] ?? { kind: 'error', id: null, code: -32600, message: 'Invalid Request', httpStatus: 200 });
    if (response.body === null) return withMcpCors(new NextResponse(null, { status: response.status }));
    return json(response.status, response.body);
  }
  if (outcomes.every((outcome) => outcome.kind === 'notification')) {
    return withMcpCors(new NextResponse(null, { status: 202 }));
  }
  return json(200, outcomes.map((outcome) => rpcResponse(outcome).body).filter((body) => body !== null));
}

export async function GET() {
  const origin = siteOrigin();
  return withMcpCors(
    NextResponse.json(
      {
        ...DIRECTORY_SERVER_INFO,
        description: DIRECTORY_INSTRUCTIONS,
        transport: 'streamable-http',
        protocol: 'jsonrpc-2.0',
        endpoint: origin + '/mcp/directory',
        method: 'POST',
        docs: origin + '/docs/mcp',
        tools: DIRECTORY_TOOL_NAMES,
      },
      { status: 200, headers: { Allow: 'GET, POST, OPTIONS' } }
    )
  );
}

export async function OPTIONS() {
  return mcpCorsPreflight();
}

export async function DELETE() {
  return json(405, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Sessions are not stored.' } });
}
