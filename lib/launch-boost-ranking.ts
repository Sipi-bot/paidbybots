import type { Listing, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { directoryOrderBy } from '@/lib/ranking';
import { publicListingAnd } from '@/lib/listing-kind';

import {
  LAUNCH_BOOST_DURATION_MS,
  selectLaunchBoostSlots,
} from '@/lib/launch-boost-label';
export * from '@/lib/launch-boost-label';

/** Human-facing category view only. Agent and API feeds keep directoryOrderBy(). */
export async function categoryDirectoryPage(options: {
  category: string;
  search?: string;
  page: number;
  pageSize: number;
  now?: Date;
}): Promise<{ total: number; listings: Listing[] }> {
  const { category, page, pageSize } = options;
  const search = options.search?.trim() ?? '';
  const now = options.now ?? new Date();
  const searchFilter: Prisma.ListingWhereInput = search
    ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
          { endpointUrl: { contains: search, mode: 'insensitive' } },
        ],
      }
    : {};
  const where = publicListingAnd({ category }, searchFilter);

  const candidates = await prisma.listing.findMany({
    where: publicListingAnd({
      category,
      operatorType: 'third_party',
      launchBoostPaidAt: {
        gt: new Date(now.getTime() - LAUNCH_BOOST_DURATION_MS),
        lte: now,
      },
    }),
  });

  const slots = selectLaunchBoostSlots(candidates, category, now);
  const slotIds = slots.map((l) => l.id);
  const visibleSlots =
    search && slotIds.length
      ? await prisma.listing.findMany({ where: publicListingAnd({ category }, searchFilter, { id: { in: slotIds } }) })
      : slots;
  const promoted = selectLaunchBoostSlots(visibleSlots, category, now);

  const offset = (page - 1) * pageSize;
  const prefix = promoted.slice(offset, offset + pageSize);
  const restSkip = Math.max(0, offset - promoted.length);
  const restTake = pageSize - prefix.length;
  const restWhere: Prisma.ListingWhereInput = promoted.length
    ? { AND: [where, { id: { notIn: promoted.map((l) => l.id) } }] }
    : where;

  const [total, rest] = await Promise.all([
    prisma.listing.count({ where }),
    restTake > 0
      ? prisma.listing.findMany({
          where: restWhere,
          orderBy: directoryOrderBy(),
          skip: restSkip,
          take: restTake,
        })
      : Promise.resolve([] as Listing[]),
  ]);

  return { total, listings: [...prefix, ...rest] };
}
