import { PrismaClient } from '@prisma/client';
import { REVSHARE_PARTNERS } from '../lib/revshare/constants';
import { normalizeWallet } from '../lib/revshare/wallets';

type PartnerSeed = (typeof REVSHARE_PARTNERS)[number];

async function seedOnePartner(prisma: PrismaClient, config: PartnerSeed) {
  const listing =
    (await prisma.listing.findUnique({ where: { id: config.listingId } })) ||
    (await prisma.listing.findUnique({ where: { endpointUrl: config.endpointUrl } }));

  const listingId = listing?.id ?? config.listingId;
  const endpointUrl = listing?.endpointUrl ?? config.endpointUrl;
  const payTo = normalizeWallet(listing?.payTo || config.payTo) ?? config.payTo;

  if (listing && config.slug === 'soora' && listing.method !== 'POST') {
    await prisma.listing.update({
      where: { id: listing.id },
      data: { method: 'POST' },
    });
  }

  const partner = await prisma.revsharePartner.upsert({
    where: { slug: config.slug },
    create: {
      slug: config.slug,
      name: config.name,
      listingId,
      endpointUrl,
      payTo,
      rate: config.rate,
      startDate: new Date(config.startDate),
      attributionWindowDays: config.attributionWindowDays,
      payoutThresholdUsd: config.payoutThresholdUsd,
      enabled: true,
    },
    update: {
      name: config.name,
      listingId,
      endpointUrl,
      payTo,
      rate: config.rate,
      startDate: new Date(config.startDate),
      attributionWindowDays: config.attributionWindowDays,
      payoutThresholdUsd: config.payoutThresholdUsd,
      enabled: true,
    },
  });

  const sellerOwn = await prisma.revshareExclusion.findFirst({
    where: { partnerId: partner.id, wallet: payTo, reason: 'seller_own' },
  });
  if (!sellerOwn) {
    await prisma.revshareExclusion.create({
      data: {
        partnerId: partner.id,
        wallet: payTo,
        reason: 'seller_own',
        note: "Seller payTo wallet. Written terms exclude the seller's own wallets.",
      },
    });
  }

  return {
    slug: partner.slug,
    listingId: partner.listingId,
    payTo: partner.payTo,
    listingFound: Boolean(listing),
  };
}

export async function seedRevsharePartners(prisma = new PrismaClient()) {
  const reports = [];
  for (const config of REVSHARE_PARTNERS) {
    reports.push(await seedOnePartner(prisma, config));
  }
  return reports;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const report = await seedRevsharePartners(prisma);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
