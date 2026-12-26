import { PrismaClient } from '@prisma/client';
import { importMcpRegistry } from '../lib/importers/fetch';
import { listingDb, upsertListing } from '../lib/importers/persist';
import { RequestBudget, cappedMax } from '../lib/importers/types';

const prisma = new PrismaClient();

async function main() {
  const maxPages = cappedMax(Number(process.env.MCP_REGISTRY_MAX_PAGES ?? 2), 20);
  const report = await importMcpRegistry({
    fetchImpl: fetch,
    budget: new RequestBudget(maxPages, Number(process.env.IMPORT_DELAY_MS ?? 500)),
    save: (row) => upsertListing(listingDb(prisma), row),
    maxPages,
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
