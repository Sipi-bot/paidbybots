import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { PageHeader } from '@/components/PageHeader';
import { PaidListingOptions } from '@/components/PaidListingOptions';
import { SubmissionForm } from '@/components/SubmissionForm';
import { prisma } from '@/lib/db';
import { siteOrigin } from '@/lib/discovery-docs';
import { newProbeQueueWhere, queueEstimateSentence, queueWait } from '@/lib/probe-queue';
import { recheckConfig } from '@/lib/recheck';

export const instant = false;

export const metadata: Metadata = {
  title: 'List an endpoint',
  description: 'Free submissions join the regular probe queue. Paid fast-track probes immediately.',
  alternates: { canonical: '/submit' },
  openGraph: {
    title: 'List an endpoint',
    description: 'Free submissions join the regular probe queue. Paid fast-track probes immediately.',
    url: `${siteOrigin()}/submit`,
  },
};

export default async function SubmitPage({
  searchParams,
}: {
  searchParams: Promise<{ endpoint?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const initialEndpoint = typeof params.endpoint === 'string' ? params.endpoint : '';
  const ahead = await prisma.listing.count({ where: newProbeQueueWhere() });
  const queueSentence = queueEstimateSentence(queueWait(ahead, recheckConfig().newBatch));
  return (
    <div>
      <PageHeader
        title="List an endpoint"
        lede="Free submissions join the regular probe queue, which the cron handles. Paid fast-track gets an immediate probe, an immediate listing if it passes, and the full /check diagnosis report saved on the listing."
      />

      <main className="mx-auto max-w-3xl px-4 py-8">
        <div className="rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
          <div className="mb-8">
            <h2 className="text-xl font-semibold mb-4">How it Works</h2>
            <ol className="list-inside list-decimal space-y-2 text-ink">
              <li>Enter your x402 endpoint URL</li>
              <li>Free submissions join the regular probe queue, which the cron handles. {queueSentence}</li>
              <li>
                Paid fast-track gets an immediate probe, an immediate listing if it passes, and the full /check
                diagnosis report saved on the listing.
              </li>
            </ol>
          </div>

          <div className="mb-8">
            <PaidListingOptions />
          </div>

          <div className="mb-8 rounded-xl border border-line bg-warn-soft p-4">
            <h3 className="mb-2 font-semibold text-warn">Requirements</h3>
            <ul className="space-y-1 text-sm text-ink">
              <li>• Your endpoint must return HTTP 402 Payment Required</li>
              <li>
                • It must include valid x402 headers: price, asset, network, payTo
              </li>
              <li>• The payTo address must be a valid Ethereum, Solana, or Kaspa address for the advertised network</li>
              <li>• No scams, illegal content, or spam</li>
            </ul>
            <p className="mt-2 text-sm text-ink">
              See our{' '}
              <Link href="/submission-rules" className="underline">
                submission rules
              </Link>{' '}
              for full details.
            </p>
          </div>

          <p className="mb-6 text-sm text-ink">
            Already imported?{' '}
            <Link href={initialEndpoint ? `/claim?endpoint=${encodeURIComponent(initialEndpoint)}` : '/claim'} className="text-warm hover:underline">
              Claim this listing (free)
            </Link>
            .
          </p>
          <SubmissionForm initialEndpoint={initialEndpoint} queueSentence={queueSentence} />
        </div>
      </main>
    </div>
  );
}
