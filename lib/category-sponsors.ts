import { z } from 'zod';

// Category Sponsorship has no separate database table. Record every active or
// reserved Category Sponsor here, or in CATEGORY_SPONSORS_JSON, before selling.
// A listing that already represents the sponsor can set listingId to avoid double counting.
export type CategorySponsor = {
  id: string;
  category: string;
  startsAt: string;
  endsAt: string;
  listingId?: string;
  // Display fields for the Category Sponsor card on page 1 of the category view.
  // The card renders only when name and an https destination are both present.
  name?: string;
  description?: string;
  destination?: string;
};

export type CategorySponsorCard = {
  id: string;
  category: string;
  name: string;
  description?: string;
  destination: string;
};

export const recordedCategorySponsors: CategorySponsor[] = [];

const sponsorSchema = z.array(
  z.object({
    id: z.string().min(1),
    category: z.string().trim().min(1),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    listingId: z.string().min(1).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().min(1).max(300).optional(),
    destination: z.string().trim().url().startsWith('https://').optional(),
  }).strict().refine((s) => Date.parse(s.endsAt) > Date.parse(s.startsAt), {
    message: 'Category Sponsorship must end after it starts.',
  })
);

export function normalizeCategory(category: string): string {
  return category.trim().toLowerCase();
}

/** Invalid configuration throws so checkout fails closed. */
export function categorySponsors(
  category: string,
  now = new Date(),
  configured: string | undefined = process.env.CATEGORY_SPONSORS_JSON
): CategorySponsor[] {
  const extra = configured?.trim() ? sponsorSchema.parse(JSON.parse(configured)) : [];
  const all = [...sponsorSchema.parse(recordedCategorySponsors), ...extra];
  // Include reservations that start in the future: a new 30-day boost could overlap them.
  return all.filter(
    (s) =>
      normalizeCategory(s.category) === normalizeCategory(category) &&
      Date.parse(s.endsAt) > now.getTime() &&
      Date.parse(s.startsAt) < now.getTime() + 30 * 24 * 60 * 60 * 1000
  );
}

/**
 * Cards for active Category Sponsors of one category, earliest start first, at most one.
 * Only sponsors that have started, have not ended, and carry a name and https destination.
 * Display only: never changes verification, scores, or agent/API/MCP ordering.
 */
export function categorySponsorCards(
  category: string,
  now = new Date(),
  configured: string | undefined = process.env.CATEGORY_SPONSORS_JSON
): CategorySponsorCard[] {
  return categorySponsors(category, now, configured)
    .filter((s) => Date.parse(s.startsAt) <= now.getTime() && Date.parse(s.endsAt) > now.getTime())
    .filter((s) => Boolean(s.name) && Boolean(s.destination) && s.destination!.startsWith('https://'))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || (a.id < b.id ? -1 : 1))
    .slice(0, 1)
    .map((s) => ({
      id: s.id,
      category: s.category,
      name: s.name!,
      description: s.description,
      destination: s.destination!,
    }));
}
