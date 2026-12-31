import { DistributionBlast } from '@/components/DistributionBlast';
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
            At checkout, enter the URL or domain of your already listed endpoint. After payment, we
            manually activate Launch Boost. For 30 days from payment, your listing is shown first in
            your category with a Sponsored label. There are at most 2 Sponsored slots per category,
            given to the earliest payments; any other Sponsored listings stay in the normal order
            and keep the label. Launch Boost does not change verification, probe results, or scores.
            Sipiteno first-party listings are not sold as Sponsored. Choose one: the free listing plus
            the optional 15 percent originated revshare, or Launch Boost. The two are not combined.
          </span>
        </li>
      </ul>
      <DistributionBlast compact />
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
