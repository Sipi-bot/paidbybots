import type { Metadata } from 'next';
import { HealthReportForm } from '@/components/HealthReportForm';
import { PageHeader } from '@/components/PageHeader';
import { siteOrigin } from '@/lib/discovery-docs';
import { stripeLinks } from '@/lib/stripe-links';

export const instant = false;

export const metadata: Metadata = {
  title: 'x402 Seller Health Report',
  description: 'Free unpaid check of why agents are not paying a domain. Score, summary, and a full fix list after email unlock.',
  alternates: { canonical: '/health' },
  openGraph: {
    title: 'x402 Seller Health Report',
    description: 'Free unpaid check of why agents are not paying a domain.',
    url: `${siteOrigin()}/health`,
  },
};

export default async function HealthPage({
  searchParams,
}: {
  searchParams: Promise<{ domain?: string }>;
}) {
  const params = await searchParams;
  const initialDomain = typeof params.domain === 'string' ? params.domain : '';
  const fixItLink = stripeLinks().fixIt;
  return (
    <div>
      <PageHeader
        title="x402 Seller Health Report"
        lede="Free check for any domain. We fetch discovery files and send unpaid requests. The score and summary are public. The full fix list unlocks with an email and consent."
      />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <div className="min-w-0 max-w-full rounded-card border border-line bg-surface p-6 shadow-card">
          <HealthReportForm initialDomain={initialDomain} fixItLink={fixItLink} />
        </div>
      </main>
    </div>
  );
}
