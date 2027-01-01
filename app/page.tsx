import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/db';
import { categorySlug, DIRECTORY_PAGE_SIZE, directoryPageCount, directorySearchQuery, pageNumber } from '@/lib/directory';
import { siteOrigin } from '@/lib/discovery-docs';
import { directoryOrderBy } from '@/lib/ranking';
import { categoryDirectoryPage } from '@/lib/launch-boost-ranking';
import { datasetJsonLd, graphJsonLd, organizationJsonLd, websiteJsonLd } from '@/lib/seo';
import { getPublicStats, type StatsDb } from '@/lib/stats';
import { publicListingAnd, publicListingWhere } from '@/lib/listing-kind';
import { SearchBar } from '@/components/SearchBar';
import { ListingCard } from '@/components/ListingCard';
import { SponsoredShelf } from '@/components/SponsoredShelf';
import { activeSponsoredShelf, previewSponsoredShelf } from '@/lib/sponsored-shelf';
import { JsonLd } from '@/components/JsonLd';

export const instant = false;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; q?: string }>;
}): Promise<Metadata> {
  const params = await searchParams;
  const page = pageNumber(params.page);
  const search = directorySearchQuery(params);
  const canonical = new URL(siteOrigin());
  if (page > 1) canonical.searchParams.set('page', String(page));
  if (search) canonical.searchParams.set('search', search);
  return {
    title: page > 1 ? `Verified x402 APIs, page ${page}` : 'Verified x402 APIs',
    description: 'Find an agent-payable API, or list and claim your own endpoint for free.',
    alternates: { canonical: `${canonical.pathname}${canonical.search}` },
    openGraph: {
      title: 'PaidByBots',
      description: 'The honest directory of agent-payable APIs.',
      url: canonical.toString(),
    },
  };
}

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

const formatCount = (value: number) => value.toLocaleString('en-US');

export default async function Home({ searchParams }: PageProps) {
  const params = await searchParams;
  const search = directorySearchQuery(params);
  const page = pageNumber(typeof params.page === 'string' ? params.page : undefined);
  const category = typeof params.category === 'string' ? params.category.trim() : '';
  const transparent = params.transparent === '1' || params.transparent === 'true';
  const baseWhere = search
    ? publicListingAnd({
        OR: [
          { name: { contains: search } },
          { description: { contains: search } },
          { endpointUrl: { contains: search } },
        ],
      })
    : publicListingWhere();
  const where = transparent ? publicListingAnd(baseWhere, { priceMatchesListing: true }) : baseWhere;

  const directory = category
    ? categoryDirectoryPage({ category, search, page, pageSize: DIRECTORY_PAGE_SIZE })
    : Promise.all([
        prisma.listing.count({ where }),
        prisma.listing.findMany({
          where,
          orderBy: directoryOrderBy(),
          take: DIRECTORY_PAGE_SIZE,
          skip: (page - 1) * DIRECTORY_PAGE_SIZE,
        }),
      ]).then(([count, rows]) => ({ total: count, listings: rows }));

  const [{ total, listings }, categoryCounts, stats] = await Promise.all([
    directory,
    prisma.listing.groupBy({
      by: ['category'],
      where: publicListingAnd({ NOT: { category: null } }),
      _count: { _all: true },
    }),
    getPublicStats(prisma as unknown as StatsDb),
  ]);

  const shelf = params.shelf_preview === '1' ? previewSponsoredShelf() : activeSponsoredShelf();
  const shelfListings = shelf && shelf.listingIds.length ? await prisma.listing.findMany({ where: publicListingAnd({ id: { in: shelf.listingIds }, operatorType: { not: 'first_party' } }) }) : [];
  const orderedShelfListings = shelf ? shelf.listingIds.map((id) => shelfListings.find((l) => l.id === id)).filter((l): l is NonNullable<typeof l> => Boolean(l)).slice(0, 6) : [];
  const categories = categoryCounts
    .filter((row) => row.category)
    .sort((left, right) => right._count._all - left._count._all)
    .slice(0, 12);
  const pageCount = directoryPageCount(total);
  const queryFor = (nextPage: number) => {
    const query = new URLSearchParams();
    if (search) query.set('search', search);
    if (category) query.set('category', category);
    if (transparent) query.set('transparent', '1');
    if (nextPage > 1) query.set('page', String(nextPage));
    const text = query.toString();
    return text ? `/?${text}` : '/';
  };

  return (
    <div>
      <JsonLd data={graphJsonLd([organizationJsonLd(), websiteJsonLd(), datasetJsonLd(stats.listings.verified402)])} />
      <section className="border-b border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:py-16">
          <p className="text-sm font-medium text-accent">Get paid by bots</p>
          <h1 className="mt-2 max-w-3xl text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
            The honest directory of agent-payable APIs
          </h1>
          <p className="mt-4 max-w-2xl text-base text-muted">
            Find an API that already answers HTTP 402, or list and claim your own endpoint for free.
          </p>
          <dl className="mt-8 grid max-w-xl grid-cols-2 gap-3">
            <div className="rounded-card border border-line bg-canvas px-4 py-3">
              <dt className="text-sm text-muted">Verified 402 endpoints</dt>
              <dd className="text-3xl font-semibold tracking-tight text-ink">{formatCount(stats.listings.verified402)}</dd>
            </div>
            <div className="rounded-card border border-line bg-canvas px-4 py-3">
              <dt className="text-sm text-muted">Verified Sipiteno tools operated by us</dt>
              <dd className="text-3xl font-semibold tracking-tight text-ink">{formatCount(stats.listings.sipitenoVerifiedTools)}</dd>
            </div>
          </dl>
          <p className="mt-3 max-w-xl text-sm text-muted">
            {formatCount(stats.listings.publicListings)} public listings, all Verified 402. {formatCount(stats.listings.total)} tracked
            in total; the rest are awaiting verification or are not payable as listed and are not shown in the directory. Listing and
            claiming are free.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="#directory" className="rounded-full bg-warm px-5 py-2.5 text-sm font-medium text-warm-ink">
              Find an API
            </a>
            <Link href="/submit" className="rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink hover:bg-canvas">
              List or claim your endpoint
            </Link>
            <Link href="/health" className="rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink hover:bg-canvas">
              Free: check why agents aren&apos;t paying you
            </Link>
          </div>
        </div>
      </section>
      <SponsoredShelf shelf={shelf} listings={orderedShelfListings} />
      <main id="directory" className="mx-auto max-w-7xl px-4 py-8">
        {category ? (<p className="mb-4 text-sm text-muted">Category: {category} · <Link href="/" className="text-warm hover:underline">All categories</Link></p>) : null}
        <h2 className="sr-only">Directory</h2>
        <SearchBar initialSearch={search} category={category} />
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {transparent ? (
            <Link
              href={(() => { const q = new URLSearchParams(); if (search) q.set('search', search); if (category) q.set('category', category); const t = q.toString(); return t ? `/?${t}` : '/'; })()}
              className="rounded-full bg-accent-soft px-3 py-1 text-accent-soft-ink hover:underline"
            >
              Price Transparent ✓ (clear filter)
            </Link>
          ) : (
            <>
              <Link
                href={(() => { const q = new URLSearchParams(); if (search) q.set('search', search); if (category) q.set('category', category); q.set('transparent', '1'); return `/?${q.toString()}`; })()}
                className="rounded-full border border-line bg-surface px-3 py-1 text-muted hover:text-ink"
              >
                Price Transparent only
              </Link>
              <Link href="/price-transparency" className="text-muted hover:text-ink hover:underline">
                What is this badge?
              </Link>
            </>
          )}
        </div>
        {categories.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {categories.map((row) => (
              <Link
                key={row.category}
                href={`/category/${categorySlug(row.category || '')}`}
                className="rounded-full border border-line bg-surface px-3 py-1 text-sm text-muted hover:text-ink"
              >
                {row.category}
              </Link>
            ))}
          </div>
        )}
        {listings.length === 0 ? (
          <p className="py-16 text-muted">No endpoints match that search.</p>
        ) : (
          <>
            <p className="my-4 text-sm text-muted">
              Showing {formatCount((page - 1) * DIRECTORY_PAGE_SIZE + 1)}-{formatCount((page - 1) * DIRECTORY_PAGE_SIZE + listings.length)} of{' '}
              {formatCount(total)}
            </p>
            <div className="grid min-w-0 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {listings.map((listing) => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-4 text-sm">
              {page > 1 && <Link href={queryFor(page - 1)} className="text-warm hover:underline">Previous</Link>}
              <span className="text-muted">
                Page {formatCount(page)} of {formatCount(pageCount)}
              </span>
              {page < pageCount && <Link href={queryFor(page + 1)} className="text-warm hover:underline">Next</Link>}
              {page < pageCount && <Link href={queryFor(pageCount)} className="text-warm hover:underline">Last</Link>}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
