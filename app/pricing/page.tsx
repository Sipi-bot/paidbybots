import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { siteOrigin } from '@/lib/discovery-docs';
import { DistributionBlast } from '@/components/DistributionBlast';
import { stripeLinks } from '@/lib/stripe-links';

export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'Free listing, Verified Fast-Track at $49, Launch Boost at $49, the Verified x402 Market Dataset at $49, and optional seller services when checkout links are published.',
  alternates: { canonical: '/pricing' },
  openGraph: {
    title: 'Pricing',
    description:
      'Free listing, Verified Fast-Track at $49, Launch Boost at $49, the Verified x402 Market Dataset at $49, and optional seller services when checkout links are published.',
    url: `${siteOrigin()}/pricing`,
  },
};

export default function PricingPage() {
  const links = stripeLinks();
  return (
    <div>
      <PageHeader
        title="Pricing"
        lede="Listing an endpoint is always free. Paid options are Stripe checkouts. There is no countdown, waitlist, or limited-seat claim."
      />
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <p className="text-sm font-medium text-accent">Always free</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">Free listing</h2>
          <p className="mt-2 text-sm text-muted">
            Submit an x402 endpoint at no charge. Free submissions join the regular probe queue.
            Claiming an imported listing is also free and unlocks the seller dashboard: per-listing discovery counts, probe history and price drift, with paid calls zero until a settled hash is recorded.
          </p>
          <p className="mt-4 flex flex-wrap gap-3 text-sm">
            <Link href="/submit" className="rounded-full bg-warm px-4 py-2 font-medium text-warm-ink">
              List an endpoint
            </Link>
            <Link href="/claim" className="rounded-full border border-line px-4 py-2 text-ink hover:bg-canvas">
              Claim a listing
            </Link>
          </p>
        </article>


        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <p className="text-sm font-medium text-muted">$29 / month, pilot</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">Seller Paid Call Watch</h2>
          <p className="mt-2 text-sm text-muted">
            Stop watching your wallet. Watch alerts you, with proof, when: a listing drops out of
            Verified 402 (gate drop); a listing link is lost; the listed price drifts from the live
            402 challenge (price drift); a probe starts failing, with the exact route and what the
            probe saw; a buyer question sits unanswered; and on your first and repeat verified
            external paid calls settled to your payTo address, with transaction hash, amount, route
            and buyer wallet. Monthly proof report included, listing transaction hashes or an
            honest zero. Pilot terms: manual setup after checkout, cancel anytime, no revenue
            share added. Watch does not guarantee paid calls and does not change ranking or
            verification. Test, probe, canary and relayer wallets are excluded from paid call alerts.
          </p>
          <p className="mt-4 flex flex-wrap gap-3">
            <a
              href={links.watch}
              className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
              rel="noopener noreferrer"
            >
              Start Watch: $29/month with Stripe
            </a>
            <a
              href="mailto:sales@sipiteno.com?subject=Seller%20Paid%20Call%20Watch%20pilot"
              className="inline-flex rounded-full border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
            >
              Questions: sales@sipiteno.com
            </a>
          </p>
          <p className="mt-2 text-sm text-muted">
            After checkout, email your host and payTo address to sales@sipiteno.com so we can
            confirm coverage and start alerts. Cancel anytime. Price shown before any tax that
            may apply.
          </p>
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <p className="text-sm font-medium text-muted">One-time · $49</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">Verified Fast-Track</h2>
          <p className="mt-2 text-sm text-muted">
            Pays for an immediate probe instead of waiting in the free queue. If the endpoint returns
            a valid HTTP 402, it is listed and the /check diagnosis is saved on the listing. If the
            probe fails, the endpoint is not listed.
          </p>
          <p className="mt-4">
            <a
              href={links.fastTrack}
              className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
              rel="noopener noreferrer"
            >
              Pay $49 with Stripe
            </a>
          </p>
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <p className="text-sm font-medium text-muted">One-time · $49 · 30 days</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">Launch Boost</h2>
          <p className="mt-2 text-sm text-muted">
            At checkout, enter the URL or domain of your already listed endpoint. After payment, we
            manually activate Launch Boost. For 30 days from payment, your listing is shown first in
            your category with a Sponsored label. There are at most 2 Sponsored slots per category,
            given to the earliest payments; any other Sponsored listings stay in the normal order
            and keep the label. Launch Boost does not change verification, probe results, or scores.
            Sipiteno first-party listings are not sold as Sponsored. Choose one: the free listing plus
            the optional 15 percent originated revshare, or Launch Boost. The two are not combined.
          </p>
          <p className="mt-4">
            <a
              href={links.launchBoost}
              className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
              rel="noopener noreferrer"
            >
              Pay $49 with Stripe
            </a>
          </p>
        </article>

        <DistributionBlast />



        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <p className="text-sm font-medium text-muted">One-time · $49</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">Verified x402 Market Dataset</h2>
          <p className="mt-2 text-sm text-muted">
            CSV and JSON of verified live 402 endpoints. Factual fields only: URL, payment terms,
            verification time, and provenance. Emailed within 1 hour of payment. Details are on{' '}
            <Link href="/dataset" className="text-warm hover:underline">
              /dataset
            </Link>
            .
          </p>
          <p className="mt-4">
            <a
              href={links.dataset}
              className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
              rel="noopener noreferrer"
            >
              Pay $49 with Stripe
            </a>
          </p>
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <p className="text-sm font-medium text-muted">One-time · $149</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">Seller Fix Sprint</h2>
          <p className="mt-2 text-sm text-muted">
            For a verified material gap only: a failing probe or price drift we can show you in
            recorded probe data. Start with the free readiness sample. If no material gap is
            verified, no charge. The $149 is credited toward the $750 Organic Payer Audit within
            14 days. Price before any tax that may apply.
          </p>
          <p className="mt-4 flex flex-wrap gap-3">
            <a
              href={links.fixSprint}
              className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
              rel="noopener noreferrer"
            >
              Start Seller Fix Sprint: $149 with Stripe
            </a>
            <a
              href="https://sipiteno.com/start#seller"
              className="inline-flex rounded-full border border-line px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
            >
              Free readiness sample first
            </a>
          </p>
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <p className="text-sm font-medium text-muted">$199 / month, or 7-day partner barter</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">Sponsored shelf</h2>
          <p className="mt-2 text-sm text-muted">
            A labelled shelf of at most 6 of your listings on the homepage. Every card says
            Sponsored and exports carry sponsored: true. Sponsorship never changes directory
            ranking, verification status, probe results, or any score. Each shelf has agreed
            start and end dates and switches off automatically at the end date. We judge it only
            on verified external paid calls with transaction hashes, shared with you after the run.
            Partner barter is reciprocal placement for 7 days, no cash, same label and metric. We only pitch a shelf after showing you your recorded metrics first. If metrics are not shown, there is no sponsored pitch.
          </p>
          <p className="mt-4"><a href="mailto:sales@sipiteno.com?subject=Sponsored%20shelf" className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink">Email: Sponsored shelf</a></p>
        </article>

        {links.sponsor && (
          <article className="rounded-card border border-line bg-surface p-6 shadow-card">
            <p className="text-sm font-medium text-muted">$199 / month</p>
            <h2 className="mt-1 text-xl font-semibold text-ink">Category Sponsor</h2>
            <p className="mt-2 text-sm text-muted">
              A labeled sponsored placement in one category. Sipiteno first-party listings stay first
              on page 1. Sponsorship is disclosed on the card and is not a verification result.
            </p>
            <p className="mt-2 text-sm text-muted">
              One Category Sponsor per category. The placement shares the 2 Sponsored slots in that
              category with Launch Boost. Email us first so we can confirm the category is available;
              we send a payment link only after that.
            </p>
            <p className="mt-4">
              <a
                href="mailto:sales@sipiteno.com?subject=Category%20Sponsor%20availability"
                className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
              >
                Email: check Category Sponsor availability
              </a>
            </p>
          </article>
        )}

        {links.tape && (
          <article className="rounded-card border border-line bg-surface p-6 shadow-card">
            <p className="text-sm font-medium text-muted">$49 / month</p>
            <h2 className="mt-1 text-xl font-semibold text-ink">Weekly x402 Market Tape</h2>
            <p className="mt-2 text-sm text-muted">
              A weekly email of verified live 402 changes: new listings, failed rechecks, and price
              or network updates drawn from the directory. It is a factual digest, not a forecast.
            </p>
            <p className="mt-4">
              <a
                href={links.tape}
                className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
                rel="noopener noreferrer"
              >
                Pay $49 with Stripe
              </a>
            </p>
          </article>
        )}

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <p className="text-sm font-medium text-muted">Optional, written agreement only</p>
          <h2 className="mt-1 text-xl font-semibold text-ink">15 percent originated revshare</h2>
          <p className="mt-2 text-sm text-muted">
            Listing and claiming are free at 0 percent by default. A seller may agree in writing
            to 15 percent on calls PaidByBots originated. Under the header terms a call counts
            only with both proofs: a valid <code>X-PaidByBots-Ref</code> marker in the seller log
            and a settled transaction hash paying the seller. No marker, no commission. No settled
            hash, no commission. The flagged test starts with an unpaid 402 request, so header
            capture is proved with no paid spend, and commission is zero until a settled flagged
            test passes. Monthly report by the 5th, payment within 14 days, balances under $10
            roll forward, either side may terminate on 14 days written notice. Full rules are in
            the{' '}
            <Link href="/attribution-spec" className="text-warm hover:underline">
              attribution spec
            </Link>
            .
          </p>
        </article>

        <p className="text-sm text-muted">
          Start with the free{' '}
          <Link href="/health" className="text-warm hover:underline">
            seller health report
          </Link>
          . Questions about a purchase go to the{' '}
          <Link href="/contact" className="text-warm hover:underline">
            contact page
          </Link>
          . Directory reads stay free.
        </p>
      </main>
    </div>
  );
}
