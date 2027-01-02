import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { BoostLeadForm } from '@/components/BoostLeadForm';
import { siteOrigin } from '@/lib/discovery-docs';

export const metadata: Metadata = {
  title: 'Thank you - what happens next',
  description:
    'Payment received. Free next step: send us any x402 endpoint and we run the seller health checks on it and email you the verdict. No upsell attached.',
  alternates: { canonical: '/thanks' },
  openGraph: {
    title: 'Thank you - what happens next',
    description:
      'Payment received. Free next step: free seller health checks on any x402 endpoint, verdict by email.',
    url: `${siteOrigin()}/thanks`,
  },
};

export default async function ThanksPage({
  searchParams,
}: {
  searchParams: Promise<{ paid?: string; product?: string }>;
}) {
  const params = await searchParams;
  const paid = params.paid === '1';
  const product = typeof params.product === 'string' ? params.product : '';
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <PageHeader
        title={paid ? 'Payment received' : 'Thanks for stopping by'}
        lede={
          paid
            ? `Your payment${product ? ` for ${product}` : ''} went through. Two things happen now, and one of them costs nothing.`
            : 'If you just paid, you are in the right place.'
        }
      />

      <article className="mt-8 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">1. What you paid for is active</h2>
        <p className="mt-2 text-sm text-muted">
          Credits and watch reports are tied to the email on the Stripe checkout. If anything looks
          off within 48 hours, reply to the receipt email and it gets fixed or refunded - no forms.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">2. Free for buyers: one endpoint mini-audit</h2>
        <p className="mt-2 text-sm text-muted">
          Send us any x402 endpoint you buy from (or run). We run the seller health checks on it -
          payTo change history, delist-risk clock, price drift - and email you the verdict with
          exact red flags. Free because you just paid us; we would rather you trust the next seller
          you pay than a stranger&apos;s manifest.
        </p>
        <BoostLeadForm />
      </article>

      <p className="mt-8 text-sm text-muted">
        Self-serve tools: <Link href="/health" className="text-warm hover:underline">/health</Link>
        {' '}(free seller health report), <Link href="/pricing" className="text-warm hover:underline">/pricing</Link>
        {' '}(all offers with guarantees), <Link href="/" className="text-warm hover:underline">catalog</Link>.
      </p>
    </main>
  );
}
