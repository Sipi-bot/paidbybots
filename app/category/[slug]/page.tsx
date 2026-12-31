import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ListingCard } from '@/components/ListingCard';
import { CategorySponsorCard } from '@/components/CategorySponsorCard';
import { categorySponsorCards } from '@/lib/category-sponsors';
import { prisma } from '@/lib/db';
import { publicListingAnd } from '@/lib/listing-kind';
import { categorySlug, DIRECTORY_PAGE_SIZE, directorySearchQuery, pageNumber } from '@/lib/directory';
import { categoryDirectoryPage } from '@/lib/launch-boost-ranking';

export const instant = false;

async function categoryName(slug: string): Promise<{ name: string; count: number } | null> {
  const rows = await prisma.listing.groupBy({
    by: ['category'],
    where: publicListingAnd({ NOT: { category: null } }),
    _count: { _all: true },
  });
  const match = rows.find((row) => row.category && categorySlug(row.category) === slug);
  if (!match?.category) return null;
  return { name: match.category, count: match._count._all };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = await categoryName(slug);
  if (!category) return { title: 'Category' };
  return {
    title: `${category.name} APIs`,
    description: `${category.count} listed ${category.name} endpoints on PaidByBots.`,
    alternates: { canonical: `/category/${slug}` },
    robots: category.count < 3 ? { index: false, follow: true } : { index: true, follow: true },
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string; search?: string; q?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const category = await categoryName(slug);
  if (!category) notFound();
  const page = pageNumber(query.page);
  const search = directorySearchQuery({
    search: typeof query.search === 'string' ? query.search : undefined,
    q: typeof query.q === 'string' ? query.q : undefined,
  });
  const { total, listings } = await categoryDirectoryPage({
    category: category.name,
    search,
    page,
    pageSize: DIRECTORY_PAGE_SIZE,
  });
  const pageHref = (next: number) => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (next > 1) params.set('page', String(next));
    const qs = params.toString();
    return `/category/${slug}${qs ? '?' + qs : ''}`;
  };
  const pageCount = Math.max(1, Math.ceil(total / DIRECTORY_PAGE_SIZE));
  // Category Sponsor card: page 1 of the unfiltered human-facing category view only.
  const sponsorCards = page === 1 && !search ? categorySponsorCards(category.name) : [];
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">← Back to directory</Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">{category.name}</h1>
          <p className="mt-2 text-sm text-gray-600">{total} {total === 1 ? 'listing' : 'listings'}</p>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 py-8">
        <form role="search" action={`/category/${slug}`} method="get" className="mb-6 flex gap-2">
          <label className="sr-only" htmlFor="category-search">Search in {category.name}</label>
          <input
            id="category-search"
            name="search"
            type="search"
            defaultValue={search}
            placeholder={`Search in ${category.name}`}
            className="w-full min-w-0 rounded-xl border border-line bg-surface px-4 py-3 text-ink"
          />
          <button type="submit" className="rounded-full bg-warm px-5 py-3 text-sm font-medium text-warm-ink">
            Search
          </button>
        </form>
        {listings.length === 0 && sponsorCards.length === 0 ? (
          <p className="text-gray-600">No listings in this category.</p>
        ) : (
          <div className="grid min-w-0 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {sponsorCards.map((card) => (
              <CategorySponsorCard key={card.id} card={card} />
            ))}
            {listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        )}
        <div className="mt-6 flex gap-4 text-sm">
          {page > 1 && (
            <Link href={pageHref(page - 1)} className="text-blue-600 hover:underline">
              Previous
            </Link>
          )}
          {page < pageCount && (
            <Link href={pageHref(page + 1)} className="text-blue-600 hover:underline">
              Next
            </Link>
          )}
        </div>
      </main>
    </div>
  );
}
