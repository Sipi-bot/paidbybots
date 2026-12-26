import { PrismaClient } from '@prisma/client';
import { importX402List } from '../lib/importers/fetch';
import { listingDb, upsertListing } from '../lib/importers/persist';
import { RequestBudget, cappedMax } from '../lib/importers/types';

const prisma = new PrismaClient();

async function main() {
  // One list page plus one detail request per service. 50 covers the 47 imported services.
  const maxRequests = cappedMax(Number(process.env.X402_LIST_MAX_REQUESTS ?? 50), 2000);
  const report = await importX402List({
    fetchImpl: fetch,
    budget: new RequestBudget(maxRequests, Number(process.env.IMPORT_DELAY_MS ?? 300)),
    save: (row) => upsertListing(listingDb(prisma), row),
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
