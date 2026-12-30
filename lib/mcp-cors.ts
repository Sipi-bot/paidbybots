/** CORS headers matching sipiteno.com/mcp, so browser-based MCP clients can call these endpoints. */
export const MCP_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
};

export function withMcpCors<T extends Response>(response: T): T {
  for (const [key, value] of Object.entries(MCP_CORS_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}

export function mcpCorsPreflight(): Response {
  return new Response(null, { status: 204, headers: { ...MCP_CORS_HEADERS } });
}
