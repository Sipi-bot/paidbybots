import { PrismaClient } from '@prisma/client';

const OPTIKA_HOLD_ID = 'hv5fef3e15a48fe0a8fcd773';
const OPTIKA_HOLD_URL = 'https://api.optika.markets/v1/whales.net';
const OPTIKA_CATEGORY = 'crypto';

async function main() {
  const prisma = new PrismaClient();
  try {
    const held = await prisma.listing.updateMany({
      where: {
        OR: [{ id: OPTIKA_HOLD_ID }, { endpointUrl: OPTIKA_HOLD_URL }],
      },
      data: {
        verified402: false,
        checkStatus: 'held: removed_by_seller_request',
        checkMessage: 'Removed at seller request (2027-01-02); kept held so ingest does not restore it.',
      },
    });

    const updated = await prisma.listing.updateMany({
      where: {
        endpointUrl: { startsWith: 'https://api.optika.markets/' },
        NOT: { endpointUrl: OPTIKA_HOLD_URL },
      },
      data: {
        category: OPTIKA_CATEGORY,
      },
    });

    const cryptoSponsors = await prisma.listing.count({
      where: { category: OPTIKA_CATEGORY, sponsored: true },
    });

    console.log(
      `optika-fix applied: held=${held.count}, categorized_crypto=${updated.count}, crypto_sponsors=${cryptoSponsors}/2`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('optika-fix failed:', err);
  process.exit(1);
});
