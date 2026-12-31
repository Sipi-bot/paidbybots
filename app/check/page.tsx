import type { Metadata } from 'next';
import { CheckForm } from '@/components/CheckForm';
import { CheckAlertForm } from '@/components/CheckAlertForm';
import { PageHeader } from '@/components/PageHeader';

export const instant = false;

export const metadata: Metadata = {
  title: 'Check an x402 endpoint',
  description: 'Unpaid check for an HTTP 402. Shows EVM, Solana, and Kaspa options, the method that answered, and whether discovery files exist.',
  alternates: { canonical: '/check' },
};

export default async function CheckPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>;
}) {
  const params = await searchParams;
  const initialUrl = typeof params.url === 'string' ? params.url : '';
  return (
    <div>
      <PageHeader
        title="Check an endpoint"
        lede="We request the URL without paying and parse the 402."
      />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <div className="min-w-0 max-w-full rounded-card border border-line bg-surface p-6 shadow-card">
          <CheckForm initialUrl={initialUrl} />
        </div>
        <div className="mt-6">
          <CheckAlertForm checkedUrl="" />
        </div>
        <section className="mt-6 space-y-3 text-sm text-muted">
          <h2 className="font-semibold text-ink">What a failure means</h2>
          <p>A Vercel DEPLOYMENT_DISABLED 402 is the hosting platform saying the deployment is off. It is not an x402 price.</p>
          <p>A Solana-only endpoint can still show a complete option here. The public directory lists EVM and Kaspa mainnet terms.</p>
          <p>A Kaspa mainnet endpoint with a valid kaspa: address can verify and be listed. Bazaar discovery leaves Kaspa payable accepts empty.</p>
          <p>An incomplete v1 body is an HTTP 402 whose accepts entry is missing an integer amount, asset, network, or payTo.</p>
          <p>POST-only means GET did not return 402 and the terms came from POST.</p>
          <p>An MCP endpoint can charge inside JSON-RPC and still answer HTTP 200. If GET and POST are not 402, the checker lists tools and makes an unpaid tools/call. A PAYMENT-REQUIRED header or result._meta x402/payment-required field can verify it as paid x402 (MCP).</p>
        </section>
      </main>
    </div>
  );
}
