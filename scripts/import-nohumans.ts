import { PrismaClient } from '@prisma/client';
import { importNohumans } from '../lib/importers/fetch';
import { listingDb, upsertListing } from '../lib/importers/persist';
import { RequestBudget, cappedMax } from '../lib/importers/types';

const prisma = new PrismaClient();

async function main() {
  const maxRows = cappedMax(Number(process.env.NOHUMANS_MAX_ROWS ?? 500), 5000);
  const report = await importNohumans({
    fetchImpl: fetch,
    budget: new RequestBudget(1, 0),
    save: (row) => upsertListing(listingDb(prisma), row),
    maxRows,
  });
  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
