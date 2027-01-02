import type { Metadata } from 'next';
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
  offers: [
    {
      '@type': 'Offer',
      name: 'AI Read Check (1 site)',
      price: '19',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: 'https://buy.stripe.com/6oU6oG5cL4la206aM80x22r',
    },
    {
      '@type': 'Offer',
      name: 'AI Read Check (3 sites)',
      price: '49',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: 'https://buy.stripe.com/dRmbJ0bB93h6fQW07u0x22O',
    },
    {
      '@type': 'Offer',
      name: 'AI Read Check (5 sites)',
      price: '75',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: 'https://buy.stripe.com/28E00i34D5pe6gmcUg0x22P',
    },
    {
      '@type': 'Offer',
      name: 'AI Read Fix (one site)',
      price: '149',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: 'https://buy.stripe.com/8x228q0Wv7xmfQWdYk0x22W',
    },
  ],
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

      <article className="mt-6 space-y-5">
        <div className="rounded-lg border border-line bg-surface p-5">
          <a
            href="https://buy.stripe.com/6oU6oG5cL4la206aM80x22r"
            data-stripe-link="plink_1UsomQCwGoUDklReKAFkbdSj"
            className="inline-block rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
          >
            Order the $19 AI Read Check
          </a>
        </div>

        <div className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-base font-semibold">Several sites?</h2>
          <p className="mt-1 text-sm text-muted">One separate written report per site.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href="https://buy.stripe.com/dRmbJ0bB93h6fQW07u0x22O"
              data-stripe-link="plink_1UtP5kCwGoUDklRetX0hysVm"
              className="rounded-full border border-line px-4 py-2 text-sm font-medium"
            >
              3 sites for $49
            </a>
            <a
              href="https://buy.stripe.com/28E00i34D5pe6gmcUg0x22P"
              data-stripe-link="plink_1UtP5mCwGoUDklReiBhU1zKa"
              className="rounded-full border border-line px-4 py-2 text-sm font-medium"
            >
              5 sites for $75
            </a>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-base font-semibold">AI Read Fix, $149, one site</h2>
          <p className="mt-2 text-sm leading-relaxed">
            We take the problems from your AI Read Check and prepare the exact changes for your
            platform, ready for you or your developer to paste in. No passwords needed. After you
            apply them, we check the site again and send you the before and after. We can&apos;t
            promise that ChatGPT will recommend you, only that it can read your pages.
          </p>
          <div className="mt-4">
            <a
              href="https://buy.stripe.com/8x228q0Wv7xmfQWdYk0x22W"
              data-stripe-link="plink_1UtTTvCwGoUDklRe9vqldmO9"
              className="inline-block rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
            >
              Order the $149 fix
            </a>
          </div>
        </div>
      </article>

      <p className="mt-6 text-xs text-muted">
        Updated January 2, 2027. PaidByBots / Sipiteno Ltd.
      </p>
    </main>
  );
}
