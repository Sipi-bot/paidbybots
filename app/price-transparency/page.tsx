import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckForm } from '@/components/CheckForm';
import { PageHeader } from '@/components/PageHeader';
import { prisma } from '@/lib/db';
import { publicListingWhere } from '@/lib/listing-kind';
import { siteOrigin } from '@/lib/discovery-docs';
import { stripeLinks } from '@/lib/stripe-links';

export const instant = false;

export const metadata: Metadata = {
  title: 'Price Transparency for x402 sellers',
  description:
    'A shopping agent abandons a cart when the price at checkout is not the price on the shelf. Same for agents paying HTTP 402: if the declared price differs from the live 402, the agent skips you. Check your endpoint free.',
  alternates: { canonical: '/price-transparency' },
};

type StatsDb = typeof prisma;

async function transparencyStats(db: StatsDb) {
  const base = publicListingWhere();
  const [declared, transparent, mismatch, failing] = await Promise.all([
    db.listing.count({ where: { ...base, verified402: true } }),
    db.listing.count({ where: { ...base, verified402: true, priceMatchesListing: true } }),
    db.listing.count({ where: { ...base, verified402: true, priceMatchesListing: false } }),
    db.listing.count({
      where: { ...base, verified402: true, priceMatchesListing: null, checkStatus: { in: ['invalid', 'error'] } },
    }),
  ]);
  return { declared, transparent, mismatch, failing };
}

const formatCount = (value: number) => value.toLocaleString('en-US');

export default async function PriceTransparencyPage() {
  const stripe = stripeLinks();
  const sellerFixHref = stripe.fixIt ?? 'https://buy.stripe.com/14A5kC9t1bNC6gm07u0x22I';
  let stats: { declared: number; transparent: number; mismatch: number; failing: number } | null = null;
  try {
    stats = await transparencyStats(prisma as unknown as StatsDb);
  } catch {
    stats = null;
  }
  const compared = stats ? stats.transparent + stats.mismatch : 0;
  const mismatchShare = compared > 0 && stats ? Math.round((stats.mismatch / compared) * 100) : null;

  return (
    <div>
      <PageHeader
        title="Price transparency for x402 sellers"
        lede="The surprise-at-checkout problem, for agents that pay HTTP 402."
      />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <section className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">The problem</h2>
          <p className="mt-3 text-sm text-muted">
            A shopper fills a cart, reaches checkout, and sees a delivery fee nobody mentioned. They leave. Agents that pay
            APIs do exactly the same: the listing says $0.01 on Base, the live 402 asks $0.05 on another chain, another token,
            or pays a different address. The agent skips the endpoint, or pays once and marks the seller unreliable.
          </p>
          <p className="mt-3 text-sm text-muted">
            PaidByBots rechecks every public listing and compares the declared terms against the live 402: amount, asset,
            network and payTo. Listings where everything matches carry the green <strong>Price Transparent</strong> badge, and
            the directory has a filter for them.
          </p>
        </section>

        <section className="mt-6 rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Live numbers</h2>
          {stats ? (
            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-canvas px-4 py-3">
                <dt className="text-xs text-muted">Verified listings</dt>
                <dd className="text-2xl font-semibold text-ink">{formatCount(stats.declared)}</dd>
              </div>
              <div className="rounded-xl border border-line bg-canvas px-4 py-3">
                <dt className="text-xs text-muted">Price Transparent</dt>
                <dd className="text-2xl font-semibold text-ink">{formatCount(stats.transparent)}</dd>
              </div>
              <div className="rounded-xl border border-line bg-canvas px-4 py-3">
                <dt className="text-xs text-muted">Mismatch found</dt>
                <dd className="text-2xl font-semibold text-ink">{formatCount(stats.mismatch)}</dd>
              </div>
              <div className="rounded-xl border border-line bg-canvas px-4 py-3">
                <dt className="text-xs text-muted">No valid 402</dt>
                <dd className="text-2xl font-semibold text-ink">{formatCount(stats.failing)}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-3 text-sm text-muted">Live counts are temporarily unavailable.</p>
          )}
          {mismatchShare !== null && (
            <p className="mt-3 text-sm text-muted">
              {mismatchShare}% of compared listings show a live 402 that differs from the declared terms.
            </p>
          )}
          <p className="mt-3 text-sm text-muted">
            <Link href="/?transparent=1" className="text-warm hover:underline">
              Browse Price Transparent listings
            </Link>{' '}
            or read the{' '}
            <a href="https://www.x402.org" className="text-warm hover:underline" rel="noopener noreferrer">
              x402 protocol
            </a>{' '}
            spec the 402 response follows.
          </p>
        </section>

        <section className="mt-6 rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Check your endpoint free</h2>
          <p className="mt-2 text-sm text-muted">
            Paste the URL. We request it without paying, parse the 402, and show what a paying agent actually sees.
          </p>
          <div className="mt-4">
            <CheckForm initialUrl="" />
          </div>
        </section>

        <section className="mt-6 rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Fix a mismatch</h2>
          <ol className="mt-3 space-y-2 text-sm text-muted">
            <li>
              <strong className="text-ink">1. Free check (60 seconds).</strong> The unpaid probe above plus your listing page
              report: exactly which field differs and by how much. No email required.
            </li>
            <li>
              <strong className="text-ink">2. Seller Fix, $29 one-time.</strong>{' '}
              <a href={sellerFixHref} className="text-warm hover:underline">
                We audit your listing against the live 402
              </a>{' '}
              and send the exact changes: price, asset, network, payTo and discovery files.
            </li>
            <li>
              <strong className="text-ink">3. Fix Sprint, $490 one-time.</strong>{' '}
              <a href={stripe.fixSprint} className="text-warm hover:underline">
                Full audit and repair
              </a>{' '}
              across your endpoints until the badge is on. Badge or money back: if your listing does not earn the Price
              Transparent badge after the sprint, you get the sprint fee back.
            </li>
          </ol>
        </section>
      </main>
    </div>
  );
}
