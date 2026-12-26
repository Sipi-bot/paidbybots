import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/db';
import { categorySlug } from '@/lib/directory';
import { siteOrigin, sitemapEntries } from '@/lib/discovery-docs';
import { publicListingWhere } from '@/lib/listing-kind';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticEntries = sitemapEntries().map((entry) => ({
    ...entry,
    lastModified: now,
  }));
  try {
    const listings = await prisma.listing.findMany({
      where: publicListingWhere(),
      select: { id: true, updatedAt: true, category: true },
    });
    const origin = siteOrigin();
    const listingEntries = listings.map((listing) => ({
      url: `${origin}/listing/${listing.id}`,
      lastModified: listing.updatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }));
    const categories = new Map<string, Date>();
    for (const listing of listings) {
      if (!listing.category) continue;
      const slug = categorySlug(listing.category);
      const previous = categories.get(slug);
      if (!previous || listing.updatedAt > previous) categories.set(slug, listing.updatedAt);
    }
    const categoryEntries = [...categories.entries()].map(([slug, lastModified]) => ({
      url: `${origin}/category/${slug}`,
      lastModified,
      changeFrequency: 'weekly' as const,
      priority: 0.4,
    }));
    return [...staticEntries, ...listingEntries, ...categoryEntries];
  } catch (error) {
    console.error('Sitemap listings skipped:', error instanceof Error ? error.message : error);
    return staticEntries;
  }
}
