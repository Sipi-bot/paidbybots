import Link from 'next/link';
import { distributionBlastCheckout } from '@/lib/distribution-blast';

const checkEmail =
  'mailto:sales@sipiteno.com?subject=' +
  encodeURIComponent('Distribution Blast: check my tool') +
  '&body=' +
  encodeURIComponent('PaidByBots listing URL:\nMCP server or A2A agent card (if available):\n');

export function DistributionBlast({ compact = false }: { compact?: boolean }) {
  const checkout = distributionBlastCheckout();
  return (
    <section
      id="distribution-blast"
      aria-labelledby="distribution-blast-title"
      className={compact ? 'mt-4 border-t border-line pt-4' : 'rounded-card border border-line bg-surface p-6 shadow-card'}
    >
      <p className="text-sm font-medium text-muted">One-time · $99 · no renewal</p>
      <h2 id="distribution-blast-title" className="mt-1 text-xl font-semibold text-ink">
        Agent Tool Distribution Blast
      </h2>
      <p className="mt-2 text-sm text-muted">
        We submit your tool to at least 25 free external agent, MCP and x402 catalogs on your behalf.
        One 30-day Launch Boost on PaidByBots is included.
      </p>
      {compact ? (
        <p className="mt-3 text-sm">
          <Link href="/boost#distribution-blast" className="font-medium text-warm hover:underline">
            See Distribution Blast details
          </Link>
        </p>
      ) : (
        <>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted">
            <li>A check of your discovery files and payment response, with suggested fixes you can publish.</li>
            <li>Within 72 hours of payment and complete intake, we make the submissions and send a report showing each one as live, pending, rejected or skipped. A second status report follows on day 14.</li>
            <li>Each catalog decides whether to publish your tool. We do not promise traffic or sales.</li>
            <li>If we make fewer than 25 agreed submissions within 72 hours, we refund the full $99. The deadline can change only if we agree in writing to wait for information from you.</li>
            <li>The included Launch Boost starts at payment and covers one listing. It shares the limit of 2 Sponsored slots per category with the $49 Launch Boost and Category Sponsorship.</li>
            <li>Choose one paid package per tool at a time. The $99 includes the Launch Boost and replaces the 15 percent revshare for the included boost period. The two are not combined.</li>
            <li>For independent sellers with a verified x402 endpoint already listed on PaidByBots. Email us before paying so we can confirm at least 25 compatible catalogs and check Sponsored availability. Some catalogs need your tool to also offer MCP.</li>
          </ul>
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <a href={checkEmail} className="inline-flex rounded-full border border-line px-4 py-2 font-medium text-ink hover:underline">
          Check my tool for free
        </a>
      </div>
      <div className="mt-4 text-sm">
        {checkout ? (
          <form action="/api/distribution-blast/checkout" method="get" className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1 text-ink">
              PaidByBots listing URL
              <input
                type="url"
                name="listing"
                required
                maxLength={2000}
                placeholder="https://paidbybots.com/listing/..."
                className="w-full rounded border border-line bg-surface px-3 py-2 text-ink"
              />
            </label>
            <button
              type="submit"
              className="inline-flex justify-center rounded-full bg-warm px-4 py-2 font-medium text-warm-ink"
            >
              Continue to Stripe, $99
            </button>
          </form>
        ) : (
          <span className="text-muted">Checkout for Distribution Blast is not open yet.</span>
        )}
        <p className="mt-2 text-muted">
          Before opening payment, we check the 2 Sponsored slots in your category, which are shared with Launch Boost and Category Sponsorship. If both are full, you can join the waiting list without paying.
        </p>
      </div>
    </section>
  );
}
