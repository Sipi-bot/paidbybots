import { PrismaClient } from '@prisma/client';
import { LAUNCH_BOOST_DURATION_MS } from '../lib/launch-boost-label';

// Usage: npx tsx scripts/activate-launch-boost.ts <listing-id> <Stripe payment time, ISO 8601 UTC>
async function main() {
  const [id, paid] = process.argv.slice(2);
  if (!id || !paid || !/(Z|[+-]\d{2}:\d{2})$/.test(paid)) {
    throw new Error('Usage: npx tsx scripts/activate-launch-boost.ts <listing-id> <payment-time ISO 8601 with timezone>');
  }
  const paidAt = new Date(paid);
  if (Number.isNaN(paidAt.getTime()) || paidAt.getTime() > Date.now()) {
    throw new Error('Payment time must be a valid time that is not in the future.');
  }
  const prisma = new PrismaClient();
  try {
    const listing = await prisma.listing.findUnique({ where: { id } });
    if (!listing) throw new Error('Listing not found.');
    if (listing.operatorType !== 'third_party') throw new Error('First-party listings cannot be Sponsored.');
    if (!listing.verified402 || !listing.category) throw new Error('Listing must be public and have a category.');
    await prisma.listing.update({ where: { id }, data: { launchBoostPaidAt: paidAt } });
    console.log(JSON.stringify({
      id,
      category: listing.category,
      launchBoostPaidAt: paidAt.toISOString(),
      endsAt: new Date(paidAt.getTime() + LAUNCH_BOOST_DURATION_MS).toISOString(),
    }));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
