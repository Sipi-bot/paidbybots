import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { PageHeader } from '@/components/PageHeader';
import {
  DATASET_DELIVERY,
  DATASET_EXCLUSIONS,
  DATASET_FIELDS,
  DATASET_PRICE_USD,
  DATASET_PROVENANCE,
} from '@/lib/dataset';
import { prisma } from '@/lib/db';
import { siteOrigin } from '@/lib/discovery-docs';
import { getPublicStats, type StatsDb } from '@/lib/stats';
import { stripeLinks } from '@/lib/stripe-links';

export const instant = false;

export const metadata: Metadata = {
  title: 'Verified x402 Market Dataset',
  description:
    'CSV and JSON of verified live 402 endpoints. Seller-published manifests only. $49, emailed within 1 hour.',
  alternates: { canonical: '/dataset' },
  openGraph: {
    title: 'Verified x402 Market Dataset',
    description:
      'CSV and JSON of verified live 402 endpoints. Seller-published manifests only. $49, emailed within 1 hour.',
    url: `${siteOrigin()}/dataset`,
  },
};

export default async function DatasetPage() {
  await connection();
  const stats = await getPublicStats(prisma as unknown as StatsDb);
  const links = stripeLinks();
  const verified402 = stats.listings.verified402;
  return (
    <div>
      <PageHeader
        title="Verified x402 Market Dataset"
        lede="A factual snapshot of verified live HTTP 402 endpoints. CSV and JSON, emailed within 1 hour."
      />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <section className="rounded-card border border-line bg-surface p-6 shadow-card">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-line bg-canvas px-4 py-3">
              <dt className="text-sm text-muted">Verified 402 endpoints</dt>
              <dd className="text-3xl font-semibold tracking-tight text-ink">{verified402}</dd>
            </div>
            <div className="rounded-xl border border-line bg-canvas px-4 py-3">
              <dt className="text-sm text-muted">Price</dt>
              <dd className="text-3xl font-semibold tracking-tight text-ink">${DATASET_PRICE_USD}</dd>
            </div>
          </dl>
          <p className="mt-3 text-sm text-muted">
            The verified count is the same figure published at{' '}
            <a href="/stats" className="text-warm hover:underline">
              /stats
            </a>{' '}
            as <code>listings.verified402</code>. The emailed file includes only rows that still
            qualify under the provenance and opt-out rules below, so it can be smaller than that
            directory total.
          </p>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-lg font-semibold text-ink">Provenance</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink">
            <li>{DATASET_PROVENANCE}</li>
            <li>{DATASET_EXCLUSIONS}</li>
            <li>Each row is a live probe result: HTTP 402 with x402 payment terms.</li>
            <li>The file contains factual listing fields only. It does not include scores, rankings, or seller contact emails.</li>
          </ul>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-lg font-semibold text-ink">Fields</h2>
          <p className="mt-2 text-sm text-muted">CSV and JSON use the same field names.</p>
          <dl className="mt-4 space-y-3 text-sm">
            {DATASET_FIELDS.map((field) => (
              <div key={field.name} className="grid gap-1 sm:grid-cols-[10rem_1fr]">
                <dt className="font-mono text-ink">{field.name}</dt>
                <dd className="text-muted">{field.detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-lg font-semibold text-ink">Delivery</h2>
          <p className="mt-2 text-sm text-muted">{DATASET_DELIVERY}</p>
          <p className="mt-4">
            <a
              href={links.dataset}
              className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
              rel="noopener noreferrer"
            >
              Pay ${DATASET_PRICE_USD} with Stripe
            </a>
          </p>
          <p className="mt-3 text-sm text-muted">
            After checkout, Stripe collects the email address used for delivery. See{' '}
            <Link href="/pricing" className="text-warm hover:underline">
              /pricing
            </Link>{' '}
            for the other paid options. Directory browsing stays free.
          </p>
        </section>
      </main>
    </div>
  );
}
