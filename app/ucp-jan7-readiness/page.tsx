import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { TrustStats } from '@/components/TrustStats';
import { siteOrigin } from '@/lib/discovery-docs';

export const BUY_LINK = 'https://buy.stripe.com/28E5kCdJheZO6gm8E00x22R';
const PDF_PATH = '/ucp-jan7-readiness-check-4k8q2.pdf';

export const metadata: Metadata = {
  title: 'UCP Jan 7 Readiness Check - survive the breaking changes',
  description:
    'On January 7, 2027 UCP ships breaking changes: http:// links fail validation and cart-to-checkout gets stricter. WooCommerce stores before 11.4 keep the old switch. This pack is the merchant checklist.',
  alternates: { canonical: '/ucp-jan7-readiness' },
  openGraph: {
    title: 'UCP Jan 7 Readiness Check',
    description:
      'The merchant checklist for surviving the January 7, 2027 UCP release without going invisible to AI shopping agents.',
    url: `${siteOrigin()}/ucp-jan7-readiness`,
  },
};

const PACK_CONTENTS = [
  'Every change shipping January 7, with the two breaking changes called out and translated into plain words.',
  'A 12-point readiness checklist: validate your profile, kill every http:// link, find the WooCommerce 11.4 switch, test Ask and Order end to end, and more.',
  'WooCommerce specifics: why stores that existed before 11.4 are invisible to agents right now, and exactly what to do about it.',
  'The Cloudflare layer: why 47 percent of stores never even get visited, and how to find your invisible-agent-traffic meter.',
  'How to test like an agent: one full walk-through (search, ask, cart, guest checkout, order status) that finds what declared capabilities hide.',
  'The economics in honest numbers: $224 average agent basket, 1-in-6,150 order share, 202x growth - what a silent failure actually costs.',
  'What to monitor in the four weeks after January 7, and a weekly readiness log template to track it.',
  'Every source cited, so you can verify each claim yourself.',
];

export default async function UcpJan7Page({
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
          title="Payment received"
          lede="Your UCP Jan 7 Readiness Check is ready. Start with checklist items 1 and 3 today: your declared release and the WooCommerce switch."
        />
        <article className="mt-8 rounded-lg border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">Download the pack</h2>
          <p className="mt-2 text-sm text-muted">
            The PDF is 10 sections, works on screen and in print. Keep one copy of the weekly log per store.
          </p>
          <a
            href={PDF_PATH}
            className="mt-4 inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
            download
          >
            Download the Readiness Check (PDF)
          </a>
        </article>
        <article className="mt-6 rounded-lg border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">If anything is off</h2>
          <p className="mt-2 text-sm text-muted">
            Reply to your Stripe receipt email within 30 days for a full refund - especially if the pack does not
            surface at least one real readiness gap in your store&apos;s agent flow. No forms, no questions.
          </p>
        </article>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <PageHeader
        title="UCP Jan 7 Readiness Check"
        lede="On January 7, 2027 the Universal Commerce Protocol ships its largest release yet, with two breaking changes. Profiles with old http:// links fail validation. Cart-to-checkout gets stricter. And WooCommerce stores that existed before 11.4 still have the agent switch off. Your store can go invisible to AI shopping agents, and nothing will tell you."
      />
      <TrustStats />

      <article className="mt-8 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">The failure nobody sees</h2>
        <p className="mt-2 text-sm text-muted">
          When a profile stops validating, agents do not email you. Routers quietly rank you lower or drop you. The
          shopper&apos;s agent answers a competitor. No dashboard shows a lost sale, because the visit never became
          one. And these baskets are worth chasing: agent-completed orders averaged $224 over Cyber Week, against
          $99 for direct purchases.
        </p>
        <p className="mt-2 text-sm text-muted">
          The scariest number in the December data is not the growth. It is that 850,000 WooCommerce stores got
          agent shopping in core on December 17 - but only new installs have it on. Everyone who ran their store
          before that day is invisible right now, and most of them believe the opposite.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">What is in the pack</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
          {PACK_CONTENTS.map((line) => (
            <li key={line.slice(0, 40)}>{line}</li>
          ))}
        </ol>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">The guarantee</h2>
        <p className="mt-2 text-sm text-muted">
          Use the checklist on your store. If it does not surface at least one real readiness gap in your agent
          flow, reply to your receipt email within 30 days and you get a full refund. The risk is ours, because a
          merchant who fixes a silent failure tells other merchants.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Get it now - $29 one time</h2>
        <p className="mt-2 text-sm text-muted">
          No subscription, no login. Pay by card through Stripe, and the download opens immediately after
          payment. Written by the PaidByBots team, the same people who run the seller-safety checks on
          agent-payable endpoints. The release lands January 7; the checklist works best before it does.
        </p>
        <a
          href={BUY_LINK}
          className="mt-4 inline-flex rounded-full bg-warm px-5 py-2.5 text-sm font-medium text-warm-ink"
          rel="nofollow noopener"
        >
          Buy the Readiness Check - $29
        </a>
        <p className="mt-3 text-xs text-muted">
          January 7 is not a marketing deadline. It is the release date. Old http:// links really will fail
          validation, and the WooCommerce switch really is off on pre-11.4 stores.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Questions</h2>
        <p className="mt-2 text-sm text-muted">
          <strong>Who is this for?</strong> Store owners on Shopify, WooCommerce, Wix and the other 27 UCP
          platforms, and the developers who maintain their stores.
        </p>
        <p className="mt-2 text-sm text-muted">
          <strong>Is this the spec?</strong> No. This is the readiness checklist built from the official release
          record and the December ecosystem data. Read the spec for the letter of the rules; use this to not break.
        </p>
        <p className="mt-2 text-sm text-muted">
          <strong>Delivery?</strong> Instant PDF download after payment. Sources are cited on the last page.
        </p>
      </article>

      <p className="mt-6 text-xs text-muted">
        PaidByBots / Sipiteno Ltd. Sources: UCP Checker, The State of Agentic Commerce - December 2026; WooCommerce
        11.4 release notes; Forter Cyber Week 2026; Triple Whale via No Hacks. See also the{' '}
        <Link href="/about" className="text-warm hover:underline">
          directory
        </Link>{' '}
        and{' '}
        <Link href="/price-transparency" className="text-warm hover:underline">
          price transparency
        </Link>
        .
      </p>
    </main>
  );
}
