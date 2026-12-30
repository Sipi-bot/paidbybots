import type { Metadata } from 'next';
import { CopyButton } from '@/components/CopyButton';
import { PageHeader } from '@/components/PageHeader';
import { siteOrigin } from '@/lib/discovery-docs';

export const metadata: Metadata = {
  title: 'MCP server',
  description: 'Connect an MCP client to the PaidByBots directory over Streamable HTTP.',
  alternates: { canonical: '/docs/mcp' },
};

const directoryTools = [
  {
    "name": "directory_stats",
    "description": "Directory totals as shown on https://paidbybots.com/stats, with generatedAt. Catalog read only.",
    "readOnly": true,
    "idempotent": true
  },
  {
    "name": "get_api",
    "description": "Get one directory listing in full by its URL: price, networks, verification status, last check, and seller website, docs, terms and privacy links when present. Catalog read only.",
    "readOnly": true,
    "idempotent": true
  },
  {
    "name": "get_quote",
    "description": "Make one unpaid probe of a listed endpoint (HTTP 402, or an MCP JSON-RPC x402 challenge) and return the status, x402 version, and decoded payment options with the price as a decimal, asset, network and payTo, plus the raw challenge: the original PAYMENT-REQUIRED header, or the original challenge body when no header was sent, sanitized and capped at 4 KB. Never sends a payment header. Private and local hosts are refused.",
    "readOnly": true,
    "idempotent": true
  },
  {
    "name": "list_recent_changes",
    "description": "List directory listings updated in the last N days (default 7, max 30). Catalog read only.",
    "readOnly": true,
    "idempotent": true
  },
  {
    "name": "search_apis",
    "description": "Search the PaidByBots directory of x402 APIs by keyword, category, network, asset, price or operator. Reads the catalog only and never contacts or pays a seller.",
    "readOnly": true,
    "idempotent": true
  },
  {
    "name": "seller_health",
    "description": "Unpaid 0-100 x402 health report for a seller domain, with checks and prioritised fixes. Probes the seller without paying.",
    "readOnly": true,
    "idempotent": true
  }
]

export default function McpDocsPage() {
  const origin = siteOrigin();
  const directoryUrl = 'https://paidbybots.com/mcp/directory';
  const directoryConfig = JSON.stringify(
    { mcpServers: { 'paidbybots-directory': { url: directoryUrl } } },
    null,
    2
  );
  const cursor = JSON.stringify({ mcpServers: { paidbybots: { url: `${origin}/mcp` } } }, null, 2);
  return (
    <div>
      <PageHeader
        title="MCP server"
        lede={`Streamable HTTP at ${origin}/mcp. Stateless JSON-RPC 2.0. The server never pays an endpoint.`}
      />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 text-sm text-ink">
        <p>
          <a href="#directory" className="text-warm hover:underline">Read-only directory server (/mcp/directory)</a>
        </p>
        <section className="rounded-card border border-line bg-surface p-6 shadow-card">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Cursor</h2>
            <CopyButton value={cursor} label="Copy config" />
          </div>
          <pre className="overflow-x-auto rounded-xl bg-canvas p-3 text-ink">{cursor}</pre>
        </section>
        <section className="rounded-card border border-line bg-surface p-6 shadow-card">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Claude Desktop</h2>
            <CopyButton value={`{\n  "mcpServers": {\n    "paidbybots": {\n      "url": "${origin}/mcp"\n    }\n  }\n}`} label="Copy config" />
          </div>
          <pre className="overflow-x-auto rounded-xl bg-canvas p-3 text-ink">{`{
  "mcpServers": {
    "paidbybots": {
      "url": "${origin}/mcp"
    }
  }
}`}</pre>
        </section>
        <section className="rounded-card border border-line bg-surface p-6 shadow-card">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Initialize</h2>
            <CopyButton
              value={`curl -s ${origin}/mcp -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'`}
              label="Copy command"
            />
          </div>
          <pre className="overflow-x-auto rounded-xl bg-canvas p-3 text-ink">{`curl -s ${origin}/mcp \\
  -H 'content-type: application/json' \\
  -H 'accept: application/json, text/event-stream' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'`}</pre>
          <p className="mt-3 text-muted">Then send <code>notifications/initialized</code> with no id. Tools: search_services, get_service, call_service, check_before_pay, list_changes, seller_health_report.</p>
          <p className="mt-3 text-muted">Paid MCP servers that return HTTP 200 with an x402 challenge on <code>tools/call</code> can still verify. <code>check_before_pay</code> uses that JSON-RPC probe and never pays.</p>
          <p className="mt-3 text-muted">For revshare partner listings, <code>get_service</code> returns a <code>referral_url</code>. Pay through that URL or <code>call_service</code> so the paying wallet can be attributed. This server never signs a payment. Partner terms: <a href="/docs/partners" className="text-warm hover:underline">/docs/partners</a>.</p>
          <p className="mt-3 text-muted">Attribution: <code>call_service</code> issues the <code>X-PaidByBots-Ref</code> header to the seller and returns it as <code>attribution_ref</code>. Pass that value back as <code>attribution_ref</code> on the paid retry so the unpaid and paid steps share one marker. Marker format and proof rules: <a href="/attribution-spec" className="text-warm hover:underline">/attribution-spec</a>. Discovery results carry <code>attribution.revshare_ready</code>, which is false until a seller passes the flagged test.</p>
        </section>
        <section id="directory" aria-labelledby="directory-heading" className="scroll-mt-40! md:scroll-mt-20! rounded-card border border-line bg-surface p-6 shadow-card [overflow-wrap:anywhere]">
          <h2 id="directory-heading" className="text-lg font-semibold">Read-only directory server</h2>
          <p className="mt-2">
            Endpoint: <code>{directoryUrl}</code>
          </p>
          <p className="mt-3 text-muted">
            This is a separate server for discovering x402 APIs. It uses Streamable HTTP and requires no authentication. It is read-only and makes no payments.
          </p>

          <h3 className="mt-6 font-semibold">Tools</h3>
          <ul className="mt-2 divide-y divide-line">
            {directoryTools.map((tool) => (
              <li key={tool.name} className="py-3">
                <code className="font-semibold">{tool.name}</code>
                <p className="mt-1">{tool.description}</p>
                <p className="mt-1 text-xs text-muted">
                  readOnly: {String(tool.readOnly)}, idempotent: {String(tool.idempotent)}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-muted">
            <code>get_quote</code> and <code>seller_health</code> send unpaid probe requests to the listed seller endpoint, which may be operated by a third party, to read its price or health. No payment is ever made.
          </p>

          <h3 className="mt-6 font-semibold">Add to Claude</h3>
          <p className="mt-2 text-muted">
            Open the Connectors directory in Claude, select <strong className="font-medium text-ink">Add</strong>, then <strong className="font-medium text-ink">Add custom connector</strong>. Enter <code>{directoryUrl}</code> as the server URL and add the connector. On Team and Enterprise plans, an Owner adds the connector under Organization settings → Connectors.
          </p>

          <div className="mt-6 mb-2 flex items-center justify-between gap-3">
            <h3 className="font-semibold">Other MCP clients</h3>
            <CopyButton value={directoryConfig} label="Copy config" />
          </div>
          <p className="mb-2 text-muted">For clients that use an <code>mcpServers</code> JSON config:</p>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl bg-canvas p-3 text-xs text-ink [overflow-wrap:normal] sm:text-sm">{directoryConfig}</pre>

          <h3 className="mt-6 font-semibold">Example prompts</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Find weather APIs on PaidByBots that accept payment on Base.</li>
            <li>Show me the details and an unpaid price quote for this PaidByBots listing.</li>
            <li>Which PaidByBots listings changed in the last seven days?</li>
          </ul>

          <p className="mt-6 text-muted">
            <a href="https://paidbybots.com/privacy" className="text-warm hover:underline">Privacy policy</a>
            {' · '}
            Support: <a href="mailto:sales@sipiteno.com" className="text-warm hover:underline">sales@sipiteno.com</a>
          </p>
        </section>
      </main>
    </div>
  );
}
