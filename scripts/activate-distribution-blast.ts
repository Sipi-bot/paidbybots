import { PrismaClient } from '@prisma/client';
import { LAUNCH_BOOST_DURATION_MS } from '../lib/launch-boost-label';
import { distributionBlastAvailability } from '../lib/distribution-blast-availability';

// Usage: npx tsx scripts/activate-distribution-blast.ts <listing-id> <Stripe payment time, ISO 8601 UTC>
// Verify the Stripe payment first. Record the monthly revshare exclusion separately.
async function main() {
  const [id, paid] = process.argv.slice(2);
  if (!id || !paid || !/(Z|[+-]\d{2}:\d{2})$/.test(paid)) {
    throw new Error('Usage: npx tsx scripts/activate-distribution-blast.ts <listing-id> <payment-time ISO 8601 with timezone>');
  }
  const paidAt = new Date(paid);
  if (Number.isNaN(paidAt.getTime()) || paidAt.getTime() > Date.now()) {
    throw new Error('Payment time must be a valid time that is not in the future.');
  }
  if (paidAt.getTime() + LAUNCH_BOOST_DURATION_MS <= Date.now()) {
    throw new Error('This Distribution Blast has expired.');
  }
  const prisma = new PrismaClient();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const availability = await distributionBlastAvailability(tx, id);
      if (!availability.ok) throw new Error(availability.message + ' Do not activate; resolve or refund the payment.');
      const listing = await tx.listing.update({ where: { id }, data: { launchBoostPaidAt: paidAt } });
      return { id, category: listing.category, launchBoostPaidAt: paidAt.toISOString() };
    }, { isolationLevel: 'Serializable' });
    console.log(JSON.stringify(result));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
