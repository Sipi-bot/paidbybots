import Link from 'next/link';
import type { Listing } from '@prisma/client';
import { ListingCard } from '@/components/ListingCard';
import type { SponsoredShelfConfig } from '@/lib/sponsored-shelf';

export function SponsoredShelf({ shelf, listings }: { shelf: SponsoredShelfConfig | null; listings: Listing[] }) {
  const shown = listings.slice(0, 6);
  return (
    <section aria-label="Sponsored shelf" className="mx-auto max-w-7xl px-4 pt-8">
      <div className="rounded-card border border-line bg-surface p-6 shadow-card">
        <p className="text-sm font-medium text-warn">Sponsored</p>
        <h2 className="mt-1 text-2xl font-semibold text-ink">{shelf ? `Sponsored shelf: ${shelf.name}` : 'Sponsored shelf'}</h2>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          A labelled shelf of at most 6 listings. Sponsorship never changes directory ranking,
          verification status, probe results, or any score. Every shelf card is labelled Sponsored
          and machine-readable exports carry sponsored: true. A shelf runs only between its agreed
          start and end dates and switches off automatically at the end date. It is judged only on
          verified external paid calls with transaction hashes, not clicks or impressions.
          {shelf ? ` This shelf ends ${shelf.endsAt.slice(0, 10)}.` : ' The first shelf is open: paid Category Sponsor at $199/month, or a 7-day partner barter with an end date and the same paid-call metric.'}
        </p>
        {shown.length > 0 ? (
          <div className="mt-5 grid min-w-0 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {shown.map((listing) => <ListingCard key={listing.id} listing={{ ...listing, sponsored: true, launchBoostPaidAt: null }} />)}
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">No partner is live on the shelf yet. <Link href="/pricing" className="text-warm hover:underline">See Category Sponsor pricing</Link> or email <a href="mailto:sales@sipiteno.com?subject=Sponsored%20shelf" className="text-warm hover:underline">sales@sipiteno.com</a> with subject Sponsored shelf.</p>
        )}
      </div>
    </section>
  );
}
