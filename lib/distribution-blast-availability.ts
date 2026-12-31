import type { Prisma, PrismaClient } from '@prisma/client';
import {
  isActiveLaunchBoost,
  LAUNCH_BOOST_DURATION_MS,
  LAUNCH_BOOST_SLOTS_PER_CATEGORY,
  showsSponsoredLabel,
} from '@/lib/launch-boost-label';
import { categorySponsors } from '@/lib/category-sponsors';

type DB = Pick<PrismaClient, 'listing'> | Pick<Prisma.TransactionClient, 'listing'>;

export type Availability =
  | { ok: true; listingId: string; category: string; occupied: number }
  | { ok: false; status: number; reason: 'invalid' | 'ineligible' | 'full' | 'active'; message: string };

export type ListingLookup = { id: string } | { endpointUrl: string };

export function parseListing(input: string | null): ListingLookup | null {
  const value = input?.trim();
  if (!value || value.length > 2000) return null;
  if (/^[a-zA-Z0-9_-]{1,100}$/.test(value)) return { id: value };
  try {
    const url = new URL(value);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
    if (['paidbybots.com', 'www.paidbybots.com'].includes(url.hostname.toLowerCase())) {
      const match = url.pathname.match(/^\/listing\/([a-zA-Z0-9_-]{1,100})\/?$/);
      return match ? { id: match[1] } : null;
    }
    return { endpointUrl: value };
  } catch {
    return null;
  }
}

export async function occupiedSponsoredSlots(db: DB, category: string, now = new Date()): Promise<number> {
  const rows = await db.listing.findMany({
    where: {
      category: { equals: category, mode: 'insensitive' },
      operatorType: { not: 'first_party' },
      OR: [
        { launchBoostPaidAt: { gt: new Date(now.getTime() - LAUNCH_BOOST_DURATION_MS) } },
        { sponsored: true },
      ],
    },
    select: { id: true, operatorType: true, sponsored: true, launchBoostPaidAt: true },
  });
  // Count conservatively, including temporarily unverified listings and future boosts.
  const occupied = new Set(
    rows
      .filter(
        (r) =>
          (r.launchBoostPaidAt && new Date(r.launchBoostPaidAt).getTime() > now.getTime() - LAUNCH_BOOST_DURATION_MS) ||
          showsSponsoredLabel(r, now)
      )
      .map((r) => r.id)
  );
  for (const sponsor of categorySponsors(category, now)) {
    occupied.add(sponsor.listingId ?? 'category-sponsor:' + sponsor.id);
  }
  return occupied.size;
}

export async function distributionBlastAvailability(
  db: DB,
  input: string | null,
  now = new Date()
): Promise<Availability> {
  const lookup = parseListing(input);
  if (!lookup) {
    return { ok: false, status: 400, reason: 'invalid', message: 'Enter a valid PaidByBots listing URL or the endpoint URL of a listed tool.' };
  }
  const listing = await db.listing.findUnique({
    where: lookup,
    select: {
      id: true, category: true, operatorType: true, verified402: true,
      listingKind: true, sponsored: true, launchBoostPaidAt: true,
    },
  });
  if (
    !listing ||
    listing.operatorType !== 'third_party' ||
    !listing.verified402 ||
    !listing.category ||
    listing.listingKind !== 'x402'
  ) {
    return { ok: false, status: 422, reason: 'ineligible', message: 'Distribution Blast is available for verified third-party x402 listings with a category. You have not been charged.' };
  }
  if (
    isActiveLaunchBoost(listing, now) ||
    (listing.launchBoostPaidAt && new Date(listing.launchBoostPaidAt).getTime() > now.getTime()) ||
    showsSponsoredLabel(listing, now) ||
    categorySponsors(listing.category, now).some((s) => s.listingId === listing.id)
  ) {
    return { ok: false, status: 409, reason: 'active', message: 'This listing already has a Sponsored placement. Buy Distribution Blast after it ends. You have not been charged.' };
  }
  const occupied = await occupiedSponsoredSlots(db, listing.category, now);
  if (occupied >= LAUNCH_BOOST_SLOTS_PER_CATEGORY) {
    return { ok: false, status: 409, reason: 'full', message: 'Both Sponsored slots in this category are taken. You have not been charged.' };
  }
  return { ok: true, listingId: listing.id, category: listing.category, occupied };
}
