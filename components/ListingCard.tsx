import Link from 'next/link';
import { Listing } from '@prisma/client';
import { claimHref } from '@/lib/directory';
import { showsSponsoredLabel } from '@/lib/launch-boost-label';
import { freeListingLabel, isLiveFreeListing, paidListingLabel } from '@/lib/listing-kind';
import { displayNetwork } from '@/lib/payment-display';
import { sourceAttribution, visiblePayment } from '@/lib/source-attribution';

export const titleRowClass =
  'flex w-full min-w-0 max-w-full flex-wrap items-start justify-between gap-x-3 gap-y-2';

export const titleTextClass = 'min-w-0 max-w-full grow basis-[18rem] [overflow-wrap:anywhere]';

export const verifiedBadgeClass =
  'inline-flex max-w-full shrink-0 items-center whitespace-nowrap rounded-full bg-accent-soft font-medium text-accent-soft-ink';

function shortText(value: string, max = 140): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

function verifiedDate(value: Date | null): string | null {
  if (!value) return null;
  const date = value.toISOString().slice(0, 10);
  const [year, month, day] = date.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${Number(day)} ${names[Number(month) - 1]} ${year}`;
}

export function ListingCard({ listing }: { listing: Listing }) {
  const payment = visiblePayment(listing);
  const attribution = sourceAttribution(listing);
  const checked = verifiedDate(listing.lastCheckedAt);
  const freeLabel = isLiveFreeListing(listing) ? freeListingLabel(listing.listingKind) : null;
  return (
    <article className="lift flex w-full min-w-0 max-w-full flex-col rounded-card border border-line bg-surface p-5 shadow-card">
      <div className={`mb-3 ${titleRowClass}`}>
        <h3 className={`${titleTextClass} text-lg font-semibold tracking-tight text-ink`}>
          <Link href={`/listing/${listing.id}`} className="hover:underline">
            {listing.name || listing.endpointUrl}
          </Link>
        </h3>
        <div className="flex max-w-full shrink-0 flex-wrap gap-2">
          {freeLabel ? (
            <span className={`${verifiedBadgeClass} px-2 py-1 text-xs`}>
              {freeLabel}
            </span>
          ) : listing.verified402 ? (
            <span className={`${verifiedBadgeClass} px-2 py-1 text-xs`}>
              {paidListingLabel(listing)}{checked ? ` · ${checked}` : ''}
            </span>
          ) : null}
          {showsSponsoredLabel(listing) && (
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-warn-soft px-2 py-1 text-xs font-medium text-warn">
              Sponsored
            </span>
          )}
        </div>
      </div>
      {listing.description ? <p className="mb-4 text-sm text-muted">{shortText(listing.description)}</p> : null}
      <dl className="space-y-1 text-sm">
        {payment.price ? (
          <div className="flex min-w-0 justify-between gap-3">
            <dt className="shrink-0 text-faint">Price</dt>
            <dd className="min-w-0 text-right font-medium text-ink [overflow-wrap:anywhere]">
              {payment.price}
              {payment.asset ? ` ${payment.asset}` : ''}
            </dd>
          </div>
        ) : null}
        {payment.network ? (
          <div className="flex min-w-0 justify-between gap-3">
            <dt className="shrink-0 text-faint">Network</dt>
            <dd className="min-w-0 text-right font-medium text-ink [overflow-wrap:anywhere]">{displayNetwork(payment.network)}</dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {listing.operatorType === 'first_party' ? (
          <span className="rounded-full bg-warm-soft px-2 py-1 text-xs font-medium text-warm-soft-ink">
            Operated by Sipiteno (us)
          </span>
        ) : listing.claimed ? (
          <span className="rounded-full bg-accent-soft px-2 py-1 text-xs font-medium text-accent-soft-ink">
            Claimed by operator
          </span>
        ) : (
          <Link
            href={claimHref(listing.endpointUrl)}
            className="rounded-full border border-line px-2 py-1 text-xs text-ink hover:bg-canvas"
          >
            Claim this listing (free)
          </Link>
        )}
        {attribution ? (
          <span className="rounded-full bg-canvas px-2 py-1 text-xs text-muted">{attribution.label}</span>
        ) : null}
      </div>
    </article>
  );
}
