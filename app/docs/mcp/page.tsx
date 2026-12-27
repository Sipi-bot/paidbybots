import type { Metadata } from 'next';
import { CopyButton } from '@/components/CopyButton';
import { PageHeader } from '@/components/PageHeader';
import { siteOrigin } from '@/lib/discovery-docs';

export const metadata: Metadata = {
  title: 'MCP server',
  description: 'Connect an MCP client to the PaidByBots directory over Streamable HTTP.',
  alternates: { canonical: '/docs/mcp' },
};

export default function McpDocsPage() {
  const origin = siteOrigin();
  const cursor = JSON.stringify({ mcpServers: { paidbybots: { url: `${origin}/mcp` } } }, null, 2);
  return (
    <div>
      <PageHeader
        title="MCP server"
        lede={`Streamable HTTP at ${origin}/mcp. Stateless JSON-RPC 2.0. The server never pays an endpoint.`}
      />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 text-sm text-ink">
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
      </main>
    </div>
  );
}
