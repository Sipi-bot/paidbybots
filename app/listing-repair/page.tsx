import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { TrustStats } from '@/components/TrustStats';
import { siteOrigin } from '@/lib/discovery-docs';

export const BUY_LINK = 'https://buy.stripe.com/cNiaEWeNl7xm0W28E00x22T';

export const metadata: Metadata = {
  title: 'Listing Repair done-for-you - fix your x402 listing, $299',
  description:
    'We repair your x402 listing end to end: challenge readability, payTo and rail fixes, preview twin, catalog resubmission, plus 30 days of Market Monitor. Passes our seller-safety check or full refund.',
  alternates: { canonical: '/listing-repair' },
  openGraph: {
    title: 'Listing Repair done-for-you',
    description: 'Your x402 listing repaired end to end by the operators who audit 250+ endpoints. $299 one time, refund guarantee.',
    url: `${siteOrigin()}/listing-repair`,
  },
};

export default async function ListingRepairPage({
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
          title="Order received"
          lede="Your Listing Repair slot is booked. Check your inbox: we ask for your endpoint URL and start the teardown the same business day."
        />
        <article className="mt-8 rounded-lg border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">What we need from you</h2>
          <p className="mt-2 text-sm text-muted">
            Reply to your Stripe receipt email with the paid endpoint URL you want repaired. Nothing else - we
            run the full teardown from the outside, exactly the way a buyer agent sees you.
          </p>
        </article>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <PageHeader
        title="Listing Repair, done for you"
        lede="You built the endpoint. But between builds, listing decay sets in quietly: the 402 header loses its description, the preview twin drifts out of sync, catalogs cull you for a wall that stopped answering. Buyers' agents see none of your effort - they see a broken challenge and move on. We repair that, end to end, in one pass."
      />
      <TrustStats />
      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">What we do</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Full teardown of your paid endpoint the way a buyer agent sees it: challenge readability, method fit, header payload size, description survival.</li>
          <li>PayTo and rail verification across Base, BSC and Celo: amounts, assets, decimals, permit2 vs EIP-3009 - the exact things agents' wallets trip on.</li>
          <li>Preview twin check: your free preview must answer 200 while the paid route answers 402. Asymmetric drift is worse than a dead listing.</li>
          <li>Catalog resubmission to the directories that matter, with a correct sample request so probes pass instead of bounce.</li>
          <li>30 days of Market Monitor included: settlement and challenge watch while the repair settles in.</li>
        </ol>
      </article>
      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">The guarantee</h2>
        <p className="mt-2 text-sm text-muted">
          When we hand the listing back, it passes our own seller-safety check - the same one we sell to buyers.
          If it does not pass, you get a full refund. We can offer that because we run 250+ paid endpoints of
          our own and know exactly what a passing wall looks like.
        </p>
      </article>
      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Price and turnaround</h2>
        <p className="mt-2 text-sm text-muted">
          $299 one time, no subscription. Teardown starts the same business day; most repairs complete within
          72 hours, catalog re-verification depends on each directory's own review speed. You get a written
          before/after report - what was broken, what we changed, what to watch.
        </p>
        <a
          href={BUY_LINK}
          className="mt-4 inline-flex rounded-full bg-warm px-5 py-2.5 text-sm font-medium text-warm-ink"
          rel="nofollow noopener"
        >
          Book Listing Repair - $299
        </a>
        <p className="mt-3 text-xs text-muted">
          Runs on the same evidence base as our weekly State of x402 reports: real probes, real settlements,
          no guesswork.
        </p>
      </article>
      <p className="mt-6 text-xs text-muted">
        PaidByBots / Sipiteno Ltd. Prefer to check yourself first?{' '}
        <Link href="/check" className="text-warm hover:underline">
          Run the free preview check
        </Link>
        . Agent operators:{' '}
        <Link href="/agent-monitor" className="text-warm hover:underline">
          Agent Monitor
        </Link>
        .
      </p>
    </main>
  );
}
