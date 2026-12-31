import { stripeLinks } from '@/lib/stripe-links';

export function PaidListingOptions({
  heading = 'Optional paid listing services',
}: {
  heading?: string;
}) {
  const links = stripeLinks();
  return (
    <section className="rounded-xl border border-line bg-canvas p-4">
      <h2 className="text-lg font-semibold text-ink">{heading}</h2>
      <p className="mt-2 text-sm text-muted">
        Listing and claiming stay free. These Stripe Payment Links are optional one-time purchases.
        Payment does not skip the 402 check, and a failing endpoint is not listed.
      </p>
      <ul className="mt-4 space-y-3 text-sm text-ink">
        <li>
          <a href={links.fastTrack} className="font-medium text-warm hover:underline" rel="noopener noreferrer">
            Verified Fast-Track — $49 one-time
          </a>
          <span className="mt-1 block text-muted">
            Immediate probe, listing if the endpoint passes, and the /check diagnosis saved on the listing.
          </span>
        </li>
        <li>
          <a href={links.launchBoost} className="font-medium text-warm hover:underline" rel="noopener noreferrer">
            Launch Boost — $49 one-time
          </a>
          <span className="mt-1 block text-muted">
            30 days ranked above non-boosted third-party listings. The card is labeled Sponsored.
            Sipiteno first-party listings stay first.
          </span>
        </li>
      </ul>
      <p className="mt-3 text-sm text-muted">
        Full price list:{' '}
        <a href="/pricing" className="text-warm hover:underline">
          /pricing
        </a>
        .
      </p>
    </section>
  );
}
