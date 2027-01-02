import type { Metadata } from 'next';
import { showsSponsoredLabel } from '@/lib/launch-boost-label';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatDistanceToNow } from 'date-fns';
import { CopyButton } from '@/components/CopyButton';
import { JsonLd } from '@/components/JsonLd';
import { titleRowClass, titleTextClass, verifiedBadgeClass } from '@/components/ListingCard';
import { prisma } from '@/lib/db';
import { applySellerRefresh } from '@/lib/seller-refresh';
import { withLiveSellerPrices } from '@/lib/seller-live-refresh';
import { claimHref } from '@/lib/directory';
import { siteOrigin } from '@/lib/discovery-docs';
import { outboundHref } from '@/lib/outbound';
import { webApiJsonLd } from '@/lib/seo';
import { readSavedCheckReport } from '@/lib/check-report';
import { listingOriginLine, sourceAttribution, visiblePayment } from '@/lib/source-attribution';
import { displayNetwork, explorerAddressUrl, isBazaarPayableNetwork } from '@/lib/payment-display';
import { domainFromEndpoint, listingBadgeSnippet } from '@/lib/domain-badge';
import { paidListingLabel } from '@/lib/listing-kind';
import { parseMismatchFields, transparencyStatusLabel, TRANSPARENCY_BADGE_LABEL } from '@/lib/price-transparency';
import { stripeLinks } from '@/lib/stripe-links';
import { findPartnerForListing, referralUrl } from '@/lib/revshare/partners';

export const instant = false;

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const listing = await prisma.listing.findUnique({
    where: { id },
    select: { name: true, description: true, endpointUrl: true, verified402: true },
  });
  if (!listing) return { title: 'Listing' };
  const title = listing.name || 'x402 endpoint';
  const description = (listing.description || listing.endpointUrl).slice(0, 180);
  return {
    title,
    description,
    // Strictly verified only in public: unverified rows are a seller status page, never indexed.
    ...(listing.verified402 ? {} : { robots: { index: false, follow: false } }),
    alternates: { canonical: `/listing/${id}` },
    openGraph: { title, description, url: `${siteOrigin()}/listing/${id}` },
  };
}

export default async function ListingPage({ params }: PageProps) {
  const { id } = await params;
  
  const storedListing = await prisma.listing.findUnique({
    where: { id },
  });
  const listing = storedListing ? (await withLiveSellerPrices([applySellerRefresh(storedListing)]))[0] : null;

  if (!listing) {
    notFound();
  }

  const payment = visiblePayment(listing);
  const payToExplorer = explorerAddressUrl(payment.network, payment.payTo);
  const originLine = listingOriginLine(listing);

  const attribution = sourceAttribution(listing);
  const savedReport = readSavedCheckReport(listing.checkReport);
  const listingDomain = domainFromEndpoint(listing.endpointUrl);
  const badgeSnippet = listing.verified402 && listingDomain ? listingBadgeSnippet({ listingId: listing.id, domain: listingDomain }) : null;
  const partner = await findPartnerForListing(listing);
  const partnerReferral = partner ? referralUrl(listing.id) : null;
  const mismatchFields = parseMismatchFields(listing.priceMismatchFields);
  const stripe = stripeLinks();
  const sellerFixHref = stripe.fixIt ?? 'https://buy.stripe.com/14A5kC9t1bNC6gm07u0x22I';
  const fixSprintHref = stripe.fixSprint;
  return (
    <div>
      {listing.verified402 ? <JsonLd data={webApiJsonLd(listing)} /> : null}
      <header className="border-b border-line bg-surface">
        <div className="mx-auto max-w-3xl px-4 py-8">
          <Link href="/" className="text-sm text-warm hover:underline">
            ← Directory
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <div className="min-w-0 max-w-full rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
          <div className="mb-6">
            <div className={`mb-4 ${titleRowClass}`}>
              <h1 className={`${titleTextClass} text-3xl font-semibold tracking-tight text-ink`}>
                {listing.name || 'Unnamed Endpoint'}
              </h1>
              <div className="flex max-w-full shrink-0 flex-wrap gap-2">
                {listing.verified402 ? (
                  <span className={`${verifiedBadgeClass} px-3 py-1 text-sm`}>
                    {paidListingLabel(listing) === 'paid x402 (MCP)' ? 'paid x402 (MCP)' : 'Verified 402'}
                    {listing.lastCheckedAt ? ` · ${listing.lastCheckedAt.toISOString().slice(0, 10)}` : ''}
                  </span>
                ) : null}
                {listing.verified402 && listing.priceMatchesListing === true && (
                  <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-accent-soft px-3 py-1 text-sm text-accent-soft-ink">
                    {TRANSPARENCY_BADGE_LABEL}
                  </span>
                )}
                {showsSponsoredLabel(listing) && (
                  <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-warn-soft px-3 py-1 text-sm text-warn">
                    Sponsored
                  </span>
                )}
              </div>
            </div>

            {listing.operatorType === 'first_party' && (
              <div className="mb-4 rounded-xl border border-line bg-warm-soft p-4">
                <p className="text-sm text-warm-soft-ink">
                  <strong>Operated by Sipiteno (us).</strong> This endpoint follows the same listing rules as every other row. It is listed first in the default directory order, and that is the only difference.
                </p>
              </div>
            )}

            {!listing.verified402 && (
              <div className="mb-4 rounded-xl border border-line bg-canvas p-4">
                <p className="text-sm text-muted">
                  <strong className="text-ink">Not verified yet.</strong> This page is a status page for the seller. It is not in the
                  public directory, discovery, catalog or sitemap until the probe sees a valid Verified 402 response.
                </p>
              </div>
            )}

            {listing.verified402 && listing.priceMatchesListing === false && (
              <div className="mb-4 rounded-xl border border-line bg-danger-soft p-4 text-danger-soft-ink">
                <p className="text-sm font-semibold">{transparencyStatusLabel('mismatch')}</p>
                <p className="mt-1 text-sm">
                  What an agent sees in the live 402 does not match this listing. Fields that differ:{' '}
                  <strong>{mismatchFields.length > 0 ? mismatchFields.join(', ') : 'price'}</strong>.
                  {mismatchFields.includes('amount') && listing.declaredPriceUsd && listing.priceUsd && (
                    <> Declared ${listing.declaredPriceUsd} &rarr; live 402 ${listing.priceUsd}.</>
                  )}
                  {mismatchFields.includes('network') && listing.declaredNetwork && listing.network && (
                    <> Declared {listing.declaredNetwork} &rarr; live {listing.network}.</>
                  )}
                  {mismatchFields.includes('payTo') && listing.declaredPayTo && listing.payTo && (
                    <> The payout address changed since the listing was declared.</>
                  )}
                </p>
                <p className="mt-2 text-sm">
                  Free report: run the unpaid check to see exactly what an agent sees. Fix it with the{' '}
                  <a href={sellerFixHref} className="underline">Seller Fix audit ($29)</a> or the{' '}
                  <a href={fixSprintHref} className="underline">Fix Sprint ($490)</a>.
                </p>
              </div>
            )}

            {listing.operatorType !== 'first_party' && (
              <p className="mb-4">
                {listing.claimed ? (
                  <span className="inline-block rounded-full bg-accent-soft px-3 py-2 text-sm font-medium text-accent-soft-ink">
                    Claimed by operator
                  </span>
                ) : (
                  <Link href={claimHref(listing.endpointUrl)} className="inline-block rounded-full border border-line px-3 py-2 text-sm text-ink hover:bg-canvas">
                    Claim this listing (free)
                  </Link>
                )}
              </p>
            )}

            {listing.claimed && listing.verified402 && (
              <p className="mb-4">
                <img src={`/badge/${listing.id}`} alt="Live 402 verified" width={280} height={44} />
              </p>
            )}

            {listingDomain && badgeSnippet && (
              <div className="mb-4">
                <p className="mb-2">
                  <img src={`/badge/${listingDomain}.svg`} alt="Listed on PaidByBots" width={280} height={44} />
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <CopyButton value={badgeSnippet} label="Copy badge HTML" />
                </div>
                <pre className="mt-2 overflow-x-auto rounded-xl bg-canvas p-3 text-xs text-ink">{badgeSnippet}</pre>
              </div>
            )}

            {attribution && (
              <p className="mb-4 text-sm text-muted">
                Source:{' '}
                {listing.sourceUrl ? (
                  <a href={outboundHref(listing.id, 'source')} className="text-warm hover:underline">
                    {attribution.label}
                  </a>
                ) : (
                  attribution.label
                )}
                {listing.sourceLicense ? ` · ${listing.sourceLicense}` : ''}
                {listing.additionalSources ? ` · Also seen in ${listing.additionalSources}` : ''}
              </p>
            )}

            {listing.description && (
              <p className="mb-6 text-ink">{listing.description}</p>
            )}
          </div>

          <div className="space-y-6 border-t border-line pt-6">
            <div>
              <h2 className="mb-4 text-lg font-semibold text-ink">Endpoint Details</h2>
              <dl className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <dt className="text-muted">URL:</dt>
                  <dd className="flex flex-wrap items-center gap-2 font-mono text-sm">
                    <a href={outboundHref(listing.id, 'endpoint')} className="break-all text-warm hover:underline">
                      {listing.endpointUrl}
                    </a>
                    <CopyButton value={listing.endpointUrl} label="Copy URL" />
                  </dd>
                </div>
                {listing.category && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Category:</dt>
                    <dd className="font-medium text-ink">{listing.category}</dd>
                  </div>
                )}
              </dl>
            </div>

            {payment.show && (
              <div>
                <h2 className="mb-4 text-lg font-semibold text-ink">Payment Information</h2>
                <dl className="space-y-3">
                  {payment.price && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Price per Request:</dt>
                      <dd className="font-medium text-ink">
                        {payment.price}{payment.asset ? ` ${payment.asset}` : ''}
                      </dd>
                    </div>
                  )}
                  {listing.endpointUrl === 'https://agents.datenschaz.de/_api/x402/evidence-table' && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Quote:</dt>
                      <dd className="font-medium text-ink">From 0.30 USDC. Formula: $0.25 plus $0.05 per claim, max 50 claims. Example quote for 4 claims: 0.45 USDC. The actual unpaid 402 quote for your input is authoritative.</dd>
                    </div>
                  )}
                  {payment.network && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Network:</dt>
                      <dd className="font-medium text-ink">{displayNetwork(payment.network)}</dd>
                    </div>
                  )}
                  {payment.payTo && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <dt className="text-muted">Pay To Address:</dt>
                      <dd className="flex flex-wrap items-center gap-2 font-mono text-sm break-all text-ink">
                        {payment.payTo}
                        <CopyButton value={payment.payTo} label="Copy payTo" />
                        {payToExplorer ? (
                          <a href={payToExplorer} className="text-warm hover:underline" rel="noreferrer" target="_blank">
                            Explorer
                          </a>
                        ) : null}
                      </dd>
                    </div>
                  )}
                  {listing.payToStableSince ? (
                    <p className="text-sm text-muted">
                      Pay To Address stable since {new Date(listing.payToStableSince).toISOString().slice(0, 10)}.
                    </p>
                  ) : null}
                  {listing.payToChangeable ? (
                    <p className="text-sm text-muted">
                      {listing.payToChangeable === 'yes'
                        ? 'Seller reports the pay-to address can be changed without re-registering.'
                        : listing.payToChangeable === 'no'
                          ? 'Seller reports the pay-to address cannot be changed without re-registering.'
                          : 'Seller answer on changing the pay-to address without re-registering: unknown.'}
                    </p>
                  ) : null}
                  {listing.verified402 && payment.network && !isBazaarPayableNetwork(payment.network) ? (
                    <p className="text-sm text-muted">
                      This network is listed in the directory. Bazaar discovery leaves payable accepts empty for it.
                    </p>
                  ) : null}
                  {partnerReferral ? (
                    <p className="text-sm text-muted">
                      Revshare referral URL:{' '}
                      <a href={partnerReferral} className="break-all text-warm hover:underline">
                        {partnerReferral}
                      </a>
                      . Pay through this URL so the paying wallet can appear on the partner statement.{' '}
                      <Link href="/docs/partners" className="text-warm hover:underline">
                        How attribution works
                      </Link>
                      .
                    </p>
                  ) : null}
                </dl>
              </div>
            )}

            {(listing.sellerContact || listing.sellerWebsite) && (
              <div>
                <h2 className="mb-4 text-lg font-semibold text-ink">Seller Information</h2>
                <dl className="space-y-3">
                  {listing.sellerContact && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Contact:</dt>
                      <dd className="font-medium text-ink">{listing.sellerContact}</dd>
                    </div>
                  )}
                  {listing.sellerWebsite && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Website:</dt>
                      <dd>
                        <a href={outboundHref(listing.id, 'website')} className="text-warm hover:underline">
                          {listing.sellerWebsite}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

            <div>
              <h2 className="mb-4 text-lg font-semibold text-ink">Verification Status</h2>
              <dl className="space-y-3">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Status:</dt>
                  <dd>
                    <span
                      className={`rounded-full px-2 py-1 text-xs ${
                        listing.checkStatus === 'valid' && listing.verified402
                          ? 'bg-accent-soft text-accent-soft-ink'
                          : listing.checkStatus === 'not_probed'
                            ? 'border border-line bg-canvas text-muted'
                            : 'bg-danger-soft text-danger'
                      }`}
                    >
                      {listing.checkStatus}
                    </span>
                  </dd>
                </div>
                {listing.lastCheckedAt && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Last Checked:</dt>
                    <dd className="text-ink">
                      {formatDistanceToNow(new Date(listing.lastCheckedAt), {
                        addSuffix: true,
                      })}
                    </dd>
                  </div>
                )}
                {listing.checkStatus === 'not_probed' && (
                  <p className="text-sm text-muted">
                    This submission is in the probe queue. It is not in the directory until the cron probe passes.
                  </p>
                )}
                {!listing.verified402 && listing.checkStatus !== 'not_probed' && (
                  <p className="text-sm text-muted">
                    Not public: only Verified 402 listings appear in the directory and discovery.
                  </p>
                )}
                {listing.checkMessage && listing.checkMessage !== savedReport?.diagnosis && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Message:</dt>
                    <dd className="text-ink">{listing.checkMessage}</dd>
                  </div>
                )}
                {savedReport && (
                  <div>
                    <dt className="text-muted">Diagnosis:</dt>
                    <dd className="mt-1 text-ink">{savedReport.diagnosis}</dd>
                    {savedReport.notes.some((note) => note !== savedReport.diagnosis) && (
                      <ul className="mt-2 space-y-1 text-sm text-muted">
                        {savedReport.notes
                          .filter((note) => note !== savedReport.diagnosis)
                          .map((note) => (
                            <li key={note}>{note}</li>
                          ))}
                      </ul>
                    )}
                  </div>
                )}
              </dl>
            </div>

            <div className="text-sm text-faint">
              <p>
                {originLine ?? (
                  <>
                    Submitted{' '}
                    {formatDistanceToNow(new Date(listing.submittedAt), {
                      addSuffix: true,
                    })}
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
