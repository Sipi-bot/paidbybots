import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ListingCard } from '@/components/ListingCard';
import { prisma } from '@/lib/db';
import { categorySlug, DIRECTORY_PAGE_SIZE, pageNumber } from '@/lib/directory';
import { directoryOrderBy } from '@/lib/ranking';
import { publicListingAnd } from '@/lib/listing-kind';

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
  searchParams: Promise<{ page?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const category = await categoryName(slug);
  if (!category) notFound();
  const page = pageNumber(query.page);
  const where = publicListingAnd({ category: category.name });
  const [total, listings] = await Promise.all([
    prisma.listing.count({ where }),
    prisma.listing.findMany({
      where,
      orderBy: directoryOrderBy(),
      take: DIRECTORY_PAGE_SIZE,
      skip: (page - 1) * DIRECTORY_PAGE_SIZE,
    }),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / DIRECTORY_PAGE_SIZE));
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
        {listings.length === 0 ? (
          <p className="text-gray-600">No listings in this category.</p>
        ) : (
          <div className="grid min-w-0 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        )}
        <div className="mt-6 flex gap-4 text-sm">
          {page > 1 && (
            <Link href={page === 2 ? `/category/${slug}` : `/category/${slug}?page=${page - 1}`} className="text-blue-600 hover:underline">
              Previous
            </Link>
          )}
          {page < pageCount && (
            <Link href={`/category/${slug}?page=${page + 1}`} className="text-blue-600 hover:underline">
              Next
            </Link>
          )}
        </div>
      </main>
    </div>
  );
}
