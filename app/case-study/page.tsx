import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { siteOrigin } from '@/lib/discovery-docs';

export const metadata: Metadata = {
  title: 'What the $19 AI Read Check looks at',
  description:
    'We open your site the way an AI assistant does and write down what it can and can\'t read. Written report within 24 hours of payment, with each problem named and a fix for it.',
  alternates: { canonical: '/case-study' },
  openGraph: {
    title: 'What the $19 AI Read Check looks at',
    description:
      'We open your site the way an AI assistant does and write down what it can and can\'t read. You get a written report within 24 hours of payment, with each problem named and a fix for it.',
    url: `${siteOrigin()}/case-study`,
    type: 'website',
  },
};

const SERVICE_JSONLD = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'AI Read Check',
  description:
    "We open your site the way an AI assistant does and write down what it can and can't read. You get a written report within 24 hours of payment, with each problem named and a fix for it.",
  url: `${siteOrigin()}/case-study`,
  offers: {
    '@type': 'Offer',
    price: '19',
    priceCurrency: 'USD',
    availability: 'https://schema.org/InStock',
  },
};

export default function AiReadCheckOverviewPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(SERVICE_JSONLD) }}
      />
      <PageHeader
        title="What the $19 AI Read Check looks at"
        lede="We open your site the way an AI assistant does and write down what it can and can't read. You get a written report within 24 hours of payment, with each problem named and a fix for it. This page describes the service, not a customer's results."
      />

      <article className="mt-6 rounded-lg border border-line bg-surface p-5">
        <div className="flex flex-wrap gap-3">
          <a
            href="https://buy.stripe.com/6oU6oG5cL4la206aM80x22r"
            data-stripe-link="plink_1UsomQCwGoUDklReKAFkbdSj"
            className="rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
          >
            Order the $19 AI Read Check
          </a>
          <Link
            href="/check"
            className="rounded-full border border-line px-4 py-2 text-sm font-medium"
          >
            Run a free preview check
          </Link>
        </div>
      </article>

      <p className="mt-6 text-xs text-muted">
        Updated January 2, 2027. PaidByBots / Sipiteno Ltd.
      </p>
    </main>
  );
}
