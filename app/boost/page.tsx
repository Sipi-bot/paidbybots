import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { BoostLeadForm } from '@/components/BoostLeadForm';
import { DistributionBlast } from '@/components/DistributionBlast';
import { siteOrigin } from '@/lib/discovery-docs';

export const LAUNCH_BOOST_49_LINK = 'https://buy.stripe.com/7sY00i34D5pe206dYk0x22h';

export const metadata: Metadata = {
  title: 'Launch Boost, $49 for 30 days',
  description:
    'Launch Boost: $49 one-time. For 30 days your listed x402 endpoint is shown first in your category with a Sponsored label, with a maximum of 2 Sponsored slots per category. Verification and scores do not change.',
  alternates: { canonical: '/boost' },
  openGraph: {
    title: 'Launch Boost, $49 for 30 days',
    description:
      'Launch Boost: $49 one-time. For 30 days your listed x402 endpoint is shown first in your category with a Sponsored label, with a maximum of 2 Sponsored slots per category. Verification and scores do not change.',
    url: `${siteOrigin()}/boost`,
  },
};

export default async function BoostPage({
  searchParams,
}: {
  searchParams: Promise<{ paid?: string }>;
}) {
  const params = await searchParams;
  const paid = params.paid === 'launch-boost';
  return (
    <div>
      <PageHeader
        title="Launch Boost"
        lede="$49 one-time. For 30 days from payment, your listed endpoint is shown first in your category with a Sponsored label."
      />
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        {paid ? (
          <p className="rounded-card border border-line bg-surface p-4 text-sm text-ink">
            If you just paid, we manually activate Launch Boost for the listing URL you entered at checkout.
          </p>
        ) : null}

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <p className="text-sm font-medium text-muted">One-time · $49 · 30 days</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">What Launch Boost includes</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted">
            <li>For 30 days from payment, your listing is shown first in your category with a Sponsored label, including category searches.</li>
            <li>There are at most 2 Sponsored slots per category, given to the earliest payments. Any other Sponsored listings stay in the normal order and keep the label.</li>
            <li>At checkout you enter the listing URL or domain, so we know which listing to activate. We activate it manually after payment.</li>
            <li>Launch Boost does not change verification, probe results, or scores. After 30 days, the listing automatically returns to the normal order.</li>
            <li>Sipiteno first-party listings are not sold as Sponsored.</li>
          </ul>
          <p className="mt-4 text-sm text-muted">
            Choose one: the free listing plus the optional 15 percent originated revshare, or this
            $49 Launch Boost. The two are not combined.
          </p>
          <p className="mt-4">
            <a
              href={LAUNCH_BOOST_49_LINK}
              className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
              rel="noopener noreferrer"
            >
              Pay $49 with Stripe
            </a>
          </p>
          <p className="mt-3 text-sm text-muted">
            The endpoint must already be listed. Listing itself stays{' '}
            <Link href="/submit" className="text-warm hover:underline">
              free
            </Link>
            . Other options are on{' '}
            <Link href="/pricing" className="text-warm hover:underline">
              /pricing
            </Link>
            .
          </p>
        </article>

        <DistributionBlast />

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Not ready to pay?</h2>
          <p className="mt-2 text-sm text-muted">
            Leave your email if you want a follow-up about Launch Boost.
          </p>
          <BoostLeadForm />
          <p className="mt-4 text-sm text-muted">
            Free first steps: the{' '}
            <Link href="/health" className="text-warm hover:underline">
              seller health report
            </Link>{' '}
            and the{' '}
            <Link href="/price-transparency" className="text-warm hover:underline">
              price transparency check
            </Link>{' '}
            cost nothing. Ongoing monitoring is Seller Watch, $29/month, on{' '}
            <Link href="/pricing" className="text-warm hover:underline">
              /pricing
            </Link>
            .
          </p>
        </article>
      </main>
    </div>
  );
}
