export const MCP_PROTOCOL_VERSION = '2025-03-26';

export const MCP_TOOLS = [
  {
    name: 'search_services',
    title: 'Search services',
    annotations: { title: 'Search services', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: 'Search verified paid API endpoints by keyword, category, network, or asset. Never pays the endpoint.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query (name, description, URL)' },
        category: { type: 'string', description: 'Filter by category' },
        network: { type: 'string', description: 'Filter by network (CAIP-2, e.g. eip155:8453)' },
        asset: { type: 'string', description: 'Filter by asset (e.g. USDC)' },
        operator_type: { type: 'string', enum: ['first_party', 'third_party'] },
        limit: { type: 'number', description: 'Maximum results (default 10)', default: 10 },
      },
    },
  },
  {
    name: 'get_service',
    title: 'Get service',
    annotations: { title: 'Get service', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description:
      'Get one verified or imported endpoint by its URL. Revshare partner listings include a referral_url and an attribution flag. Pay through that URL or call_service so PaidByBots issues the X-PaidByBots-Ref marker. Spec: https://paidbybots.com/attribution-spec. This server never signs a payment.',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The endpoint URL' } },
      required: ['url'],
    },
  },
  {
    name: 'call_service',
    title: 'Call partner service',
    annotations: { title: 'Call partner service', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    description:
      'Forward an unpaid or buyer-paid request to a revshare partner listing. Issues or forwards the X-PaidByBots-Ref attribution marker and returns it as attribution_ref. Records the agent identifier and, when a payment header is present, the payer wallet. Never signs, never custodies funds, and never adds a payment of its own.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Partner endpoint URL' },
        listing_id: { type: 'string', description: 'Partner listing id' },
        method: { type: 'string', description: 'HTTP method (default GET)' },
        query: { type: 'object', description: 'Query parameters forwarded to the seller' },
        body: { type: 'string', description: 'Optional request body for POST' },
        payment_header: {
          type: 'string',
          description: 'Buyer-supplied PAYMENT-SIGNATURE or X-PAYMENT value. Forwarded unchanged.',
        },
        agent_id: { type: 'string', description: 'Stable identifier for the calling agent' },
        attribution_ref: {
          type: 'string',
          description:
            'Optional marker from an earlier unpaid call_service response, format pbb_<seller>_<campaign>_<nonce>. Reuse it on the paid retry. A marker naming another seller is replaced.',
        },
      },
    },
  },
  {
    name: 'check_before_pay',
    title: 'Check before pay',
    annotations: { title: 'Check before pay', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    description: 'Unpaid live probe. Reports whether an endpoint returns HTTP 402, or an MCP JSON-RPC x402 challenge on HTTP 200. This server never pays.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The endpoint URL to check' },
        max_price_usd: { type: 'number', description: 'Maximum acceptable price in USD' },
      },
      required: ['url'],
    },
  },
  {
    name: 'list_changes',
    title: 'List recent changes',
    annotations: { title: 'List recent changes', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    description: 'List listings updated in the last N days.',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'number', description: 'Days to look back (default 7)', default: 7 },
        limit: { type: 'number', description: 'Maximum results (default 20)', default: 20 },
      },
    },
  },
  {
    name: 'seller_health_report',
    title: 'Seller health report',
    annotations: { title: 'Seller health report', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    description: 'Unpaid x402 seller health report for a domain. Returns a 0-100 score, checks, and prioritised fixes. Never pays.',
    inputSchema: {
      type: 'object',
      properties: {
        domain: { type: 'string', description: 'Seller domain, for example api.example.com' },
      },
      required: ['domain'],
    },
  },
] as const;

export type JsonRpcId = string | number | null;

export type RpcOutcome =
  | { kind: 'notification' }
  | { kind: 'result'; id: JsonRpcId; result: unknown }
  | { kind: 'error'; id: JsonRpcId; code: number; message: string; httpStatus: number };

export function rpcResponse(outcome: RpcOutcome): { status: number; body: unknown | null } {
  if (outcome.kind === 'notification') return { status: 202, body: null };
  if (outcome.kind === 'error') {
    return {
      status: outcome.httpStatus,
      body: { jsonrpc: '2.0', id: outcome.id, error: { code: outcome.code, message: outcome.message } },
    };
  }
  return { status: 200, body: { jsonrpc: '2.0', id: outcome.id, result: outcome.result } };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readId(value: unknown): JsonRpcId | undefined {
  if (value === undefined) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'number') return value;
  return undefined;
}

export type McpServerOptions = {
  serverName?: string;
  serverVersion?: string;
  instructions?: string;
  tools?: ReadonlyArray<Record<string, unknown>>;
};

const DEFAULT_SERVER_NAME = 'paidbybots';
const DEFAULT_SERVER_VERSION = '1.0.0';

export async function dispatchMcp(
  message: unknown,
  callTool: (name: string, args: Record<string, unknown>) => Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }>,
  options: McpServerOptions = {}
): Promise<RpcOutcome> {
  const record = asRecord(message);
  if (!record || record.jsonrpc !== '2.0' || typeof record.method !== 'string') {
    return { kind: 'error', id: readId(record?.id) ?? null, code: -32600, message: 'Invalid Request', httpStatus: 200 };
  }
  const method = record.method;
  const id = readId(record.id);
  if (id === undefined) {
    return { kind: 'notification' };
  }
  const params = asRecord(record.params) ?? {};

  if (method === 'initialize') {
    return {
      kind: 'result',
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: options.serverName ?? DEFAULT_SERVER_NAME, version: options.serverVersion ?? DEFAULT_SERVER_VERSION },
        ...(options.instructions ? { instructions: options.instructions } : { instructions: 'Search the PaidByBots directory of verified x402 APIs. check_before_pay probes without paying. seller_health_report scores a seller domain without paying. call_service can forward a buyer-supplied payment header to a revshare partner and issues the X-PaidByBots-Ref attribution marker. Spec: https://paidbybots.com/attribution-spec. This server never signs or originates a payment.' }),
      },
    };
  }
  if (method === 'ping') return { kind: 'result', id, result: {} };
  if (method === 'notifications/initialized') return { kind: 'result', id, result: {} };
  const tools = options.tools ?? MCP_TOOLS;
  if (method === 'tools/list') return { kind: 'result', id, result: { tools } };
  if (method === 'tools/call') {
    const name = params.name;
    if (typeof name !== 'string' || !tools.some((tool) => tool.name === name)) {
      return { kind: 'error', id, code: -32602, message: 'Unknown tool', httpStatus: 200 };
    }
    const args = asRecord(params.arguments) ?? {};
    try {
      const result = await callTool(name, args);
      return { kind: 'result', id, result };
    } catch (error) {
      return {
        kind: 'error',
        id,
        code: -32603,
        message: error instanceof Error ? error.message : 'Internal error',
        httpStatus: 200,
      };
    }
  }
  return { kind: 'error', id, code: -32601, message: 'Method not found', httpStatus: 200 };
}

export function mcpInfoPayload(origin: string, options: McpServerOptions = {}) {
  const tools = options.tools ?? MCP_TOOLS;
  return {
    name: options.serverName ?? DEFAULT_SERVER_NAME,
    ...(options.instructions ? { description: options.instructions } : {
    description:
      'PaidByBots MCP server for the verified x402 API directory. POST a JSON-RPC 2.0 message to this URL. This server never signs or originates a payment. call_service can forward a buyer payment header to a revshare partner.',
    }),
    transport: 'streamable-http',
    protocol: 'jsonrpc-2.0',
    endpoint: `${origin}/mcp`,
    method: 'POST',
    docs: `${origin}/docs/mcp`,
    attribution_spec: `${origin}/attribution-spec`,
    tools: tools.map((tool) => tool.name),
  };
}

export function acceptAllowsJson(header: string | null): boolean {
  if (!header) return true;
  const value = header.toLowerCase();
  return value.includes('application/json') || value.includes('text/event-stream') || value.includes('*/*');
}
