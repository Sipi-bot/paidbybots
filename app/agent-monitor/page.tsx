import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { TrustStats } from '@/components/TrustStats';
import { siteOrigin } from '@/lib/discovery-docs';

export const BUY_LINK = 'https://buy.stripe.com/5kQ5kC20z18Y7kq2fC0x22U';

export const metadata: Metadata = {
  title: 'Agent Monitor - unlimited can-i-pay pre-checks, $19/mo flat',
  description:
    'Flat monthly subscription for agent operators: unlimited x402 can-i-pay pre-checks before your agent pays a new seller, plus a payment receipt for every settled call.',
  alternates: { canonical: '/agent-monitor' },
  openGraph: {
    title: 'Agent Monitor',
    description: 'Unlimited x402 can-i-pay pre-checks and payment receipts for agent operators. $19/month, cancel anytime.',
    url: `${siteOrigin()}/agent-monitor`,
  },
};

export default async function AgentMonitorPage({
  searchParams,
}: {
  searchParams: Promise<{ paid?: string }>;
}) {
  const params = await searchParams;
  const paid = params.paid === '1';

  if (paid) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <PageHeader
          title="Subscription active"
          lede="Welcome to Agent Monitor. Check your inbox: we activate your flat-rate pre-checks within 24 hours of your first payment."
        />
        <article className="mt-8 rounded-lg border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">What happens next</h2>
          <p className="mt-2 text-sm text-muted">
            Reply to your Stripe receipt email (or write to sales@sipiteno.com) with the email address your
            operator or agent uses for support. We register it as your subscriber contact and confirm when your
            unlimited pre-check lane is live.
          </p>
        </article>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <PageHeader
        title="Agent Monitor"
        lede="You run agents that pay for API calls. Every unfamiliar seller is a small gamble: is the price honest, is the recipient stable, is the wall even payable? Pre-checking each one at per-call rates works, but the meter never stops. Agent Monitor is the flat version: $19 a month, unlimited can-i-pay pre-checks, a receipt for every settled call."
      />
      <TrustStats />
      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">What you get</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Unlimited can-i-pay checks on any x402 endpoint: live 402 challenge read, price, asset, network, payTo recipient, timeout, and a pay / pay_with_limits / do_not_pay verdict.</li>
          <li>Probe history composed into the verdict: payTo and price change log, uptime, third-party catalog corroboration - the same evidence bundle our per-call buyers get.</li>
          <li>A payment receipt for every settled call, so your operator logs stay auditable.</li>
          <li>Priority handling: subscriber checks run through the dedicated lane, not the public queue.</li>
        </ol>
      </article>
      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">The math</h2>
        <p className="mt-2 text-sm text-muted">
          A single can-i-pay verdict costs $0.05 per call. If your agents vet more than 380 sellers a month, the
          meter passes $19. Operators doing discovery passes, marketplace sweeps or nightly procurement runs
          cross that line quickly. At $19 flat, a check costs the same whether you run ten or ten thousand.
        </p>
      </article>
      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Activation and terms</h2>
        <p className="mt-2 text-sm text-muted">
          Subscribe by card through Stripe. After payment, reply to your receipt email and we activate your
          subscriber lane within 24 hours. Month to month, cancel any time, no lock-in. Fair-use applies: one
          operating team per subscription; heavy multi-team usage gets a volume conversation, not a ban.
        </p>
        <a
          href={BUY_LINK}
          className="mt-4 inline-flex rounded-full bg-warm px-5 py-2.5 text-sm font-medium text-warm-ink"
          rel="nofollow noopener"
        >
          Subscribe - $19/month
        </a>
        <p className="mt-3 text-xs text-muted">
          Built by the operators who run 250+ paid x402 endpoints and publish the weekly State of x402 data. We
          use these checks on our own money.
        </p>
      </article>
      <p className="mt-6 text-xs text-muted">
        PaidByBots / Sipiteno Ltd. Per-call version without subscription:{' '}
        <Link href="/check" className="text-warm hover:underline">
          free preview here
        </Link>
        . Sellers side:{' '}
        <Link href="/listing-repair" className="text-warm hover:underline">
          Listing Repair
        </Link>
        .
      </p>
    </main>
  );
}
