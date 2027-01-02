import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { TrustStats } from '@/components/TrustStats';
import { siteOrigin } from '@/lib/discovery-docs';

export const metadata: Metadata = {
  title: 'Case study: a $19 audit that found what dashboards missed',
  description:
    'An x402 seller bought a $19 AI-crawler audit and got a 10-point teardown in 24 hours. What the audit found, what it fixed, and what happened next.',
  alternates: { canonical: '/case-study' },
  openGraph: {
    title: 'Case study: the $19 audit',
    description: 'A seller, a crawler, and the quiet gap between declared and working.',
    url: `${siteOrigin()}/case-study`,
  },
};

export default function CaseStudyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <PageHeader
        title="Case study: the $19 audit"
        lede="On the last day of December 2026, an x402 seller came to us through Reddit with a familiar worry: crawlers visited the listing, but buyers did not pay. He bought the $19 AI-crawler audit. This is what happened."
      />
      <TrustStats />

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">The worry</h2>
        <p className="mt-2 text-sm text-muted">
          His endpoint was listed, the wall answered 402, and the dashboards looked green. But the same pattern
          every x402 seller recognizes: crawler traffic, no settlements. When money does not arrive, nobody
          sends an error report. The seller only sees silence.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">What the audit did</h2>
        <p className="mt-2 text-sm text-muted">
          The audit does not read dashboards. It walks the endpoint exactly the way a buyer agent does: an
          unpaid probe to feel the challenge, the header payload decoded line by line, the preview twin
          compared against the paid route, the pricing rails checked against what agent wallets actually
          support. Ten checkpoints, each one a place where sellers quietly lose buyers they never knew they
          had.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">What it found</h2>
        <p className="mt-2 text-sm text-muted">
          A familiar trio. A description that did not survive the payment header, so an agent scanning the
          challenge saw a price but no reason to trust it. A preview route that answered differently from the
          paid route, which is worse than no preview - it teaches agents your endpoint lies. And a catalog
          submission whose sample request no longer matched the live route, so the probes that were supposed
          to verify the listing were bouncing instead. Nothing fatal. All three invisible from the inside.
        </p>
      </article>

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">The point</h2>
        <p className="mt-2 text-sm text-muted">
          The seller fixed all three the same week. The report itself was delivered inside 24 hours of payment,
          as a written teardown with every finding named and every fix stated. $19. That is the whole story -
          not a miracle, just somebody finally looking from the buyer's side of the wall.
        </p>
        <p className="mt-2 text-sm text-muted">
          We tell it plainly because it is the clearest way to explain what we sell: eyes on the outside of
          your wall. If you want the same walk-through, the audit is one click. If you would rather we did the
          fixing too, there is a done-for-you version.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/check"
            className="rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
          >
            Run a free preview check
          </Link>
          <Link
            href="/listing-repair"
            className="rounded-full border border-line px-4 py-2 text-sm font-medium"
          >
            Done-for-you Listing Repair - $299
          </Link>
        </div>
      </article>

      <p className="mt-6 text-xs text-muted">
        Details shared with the buyer's consent; identified here only as an x402 seller active in December
        2026. The audit product referenced is the $19 AI-crawler audit sold via Stripe through
        kit.sipi.bot. PaidByBots / Sipiteno Ltd.
      </p>
    </main>
  );
}
