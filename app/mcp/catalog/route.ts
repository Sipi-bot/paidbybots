import { NextRequest, NextResponse } from 'next/server';
import { logRequest } from '@/lib/access-log';
import { siteOrigin } from '@/lib/discovery-docs';
import { acceptAllowsJson, dispatchMcp, rpcResponse, type RpcOutcome } from '@/lib/mcp-jsonrpc';
import { mcpCorsPreflight, withMcpCors } from '@/lib/mcp-cors';
import {
  CATALOG_INSTRUCTIONS,
  CATALOG_MCP_TOOLS,
  CATALOG_SERVER_INFO,
  callCatalogTool,
  catalogMcpInfoPayload,
} from '@/lib/mcp-catalog';

const CATALOG_MAX_BATCH = 10;
// Each call_endpoint spends one unpaid probe plus one forwarded request.
const CATALOG_MAX_PAID_CALLS_PER_REQUEST = 3;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export async function POST(request: NextRequest) {
  if (!acceptAllowsJson(request.headers.get('accept'))) {
    return withMcpCors(NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Accept must include application/json or text/event-stream' } },
      { status: 406 }
    ));
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return withMcpCors(NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: body is not valid JSON' } },
      { status: 400 }
    ));
  }

  const messages = Array.isArray(payload) ? payload : [payload];
  if (messages.length > CATALOG_MAX_BATCH) {
    return withMcpCors(NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request: a batch may contain at most ' + CATALOG_MAX_BATCH + ' requests.' } },
      { status: 400 }
    ));
  }
  const paidCalls = messages.filter((message) => {
    const record = asRecord(message);
    if (!record || record.method !== 'tools/call') return false;
    return asRecord(record.params)?.name === 'call_endpoint';
  }).length;
  if (paidCalls > CATALOG_MAX_PAID_CALLS_PER_REQUEST) {
    return withMcpCors(NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request: at most ' + CATALOG_MAX_PAID_CALLS_PER_REQUEST + ' call_endpoint calls are allowed per request.' } },
      { status: 400 }
    ));
  }

  const outcomes: RpcOutcome[] = [];
  for (const message of messages) {
    const record = asRecord(message);
    const method = record && typeof record.method === 'string' ? record.method : null;
    const params = record ? asRecord(record.params) : null;
    const toolName = method === 'tools/call' && typeof params?.name === 'string' ? params.name : null;
    await logRequest(request, { path: '/mcp/catalog', channel: 'mcp', mcpTool: toolName });
    outcomes.push(await dispatchMcp(
      message,
      (name, args) => callCatalogTool(name, args, { headers: request.headers }),
      {
        serverName: CATALOG_SERVER_INFO.name,
        serverVersion: CATALOG_SERVER_INFO.version,
        instructions: CATALOG_INSTRUCTIONS,
        tools: CATALOG_MCP_TOOLS,
      }
    ));
  }

  if (!Array.isArray(payload)) {
    const response = rpcResponse(outcomes[0] ?? { kind: 'error', id: null, code: -32600, message: 'Invalid Request', httpStatus: 200 });
    if (response.body === null) return withMcpCors(new NextResponse(null, { status: response.status }));
    return withMcpCors(NextResponse.json(response.body, { status: response.status }));
  }
  if (outcomes.every((outcome) => outcome.kind === 'notification')) {
    return withMcpCors(new NextResponse(null, { status: 202 }));
  }
  return withMcpCors(NextResponse.json(
    outcomes.map((outcome) => rpcResponse(outcome).body).filter((body) => body !== null)
  ));
}

export async function GET() {
  return withMcpCors(
    NextResponse.json(
      catalogMcpInfoPayload(siteOrigin()),
      { status: 200, headers: { Allow: 'GET, POST, OPTIONS' } }
    )
  );
}

export async function OPTIONS() {
  return mcpCorsPreflight();
}

export async function DELETE() {
  return withMcpCors(NextResponse.json(
    { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Sessions are not stored.' } },
    { status: 405, headers: { Allow: 'POST' } }
  ));
}

