import type { Listing } from '@prisma/client';

export const LAUNCH_BOOST_DAYS = 30;
export const LAUNCH_BOOST_SLOTS_PER_CATEGORY = 2;
export const LAUNCH_BOOST_DURATION_MS = LAUNCH_BOOST_DAYS * 24 * 60 * 60 * 1000;

export type BoostListing = Pick<Listing, 'id' | 'category' | 'operatorType'> & {
  launchBoostPaidAt?: Date | null;
  verified402?: boolean;
};

export function isActiveLaunchBoost(listing: Pick<Listing, 'operatorType'> & { launchBoostPaidAt?: Date | null }, now = new Date()): boolean {
  if (listing.operatorType !== 'third_party' || !listing.launchBoostPaidAt) return false;
  const paid = new Date(listing.launchBoostPaidAt).getTime();
  const current = now.getTime();
  return Number.isFinite(paid) && paid <= current && current < paid + LAUNCH_BOOST_DURATION_MS;
}

export function showsSponsoredLabel(
  listing: Pick<Listing, 'operatorType' | 'sponsored'> & { launchBoostPaidAt?: Date | null },
  now = new Date()
): boolean {
  if (listing.operatorType === 'first_party') return false;
  if (listing.launchBoostPaidAt) return isActiveLaunchBoost(listing, now);
  return listing.sponsored;
}

/** Pick the earliest paid active boosts in each category. */
export function selectLaunchBoostSlots<T extends BoostListing>(candidates: T[], category: string, now = new Date()): T[] {
  return candidates
    .filter((l) => l.category === category && l.verified402 !== false && isActiveLaunchBoost(l, now))
    .slice()
    .sort((a, b) => {
      const diff = new Date(a.launchBoostPaidAt!).getTime() - new Date(b.launchBoostPaidAt!).getTime();
      if (diff !== 0) return diff;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    })
    .slice(0, LAUNCH_BOOST_SLOTS_PER_CATEGORY);
}
