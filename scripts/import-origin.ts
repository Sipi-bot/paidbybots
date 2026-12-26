import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import { importOriginFiles } from '../lib/importers/fetch';
import { listingDb, upsertListing } from '../lib/importers/persist';
import { RequestBudget, cappedMax } from '../lib/importers/types';

const prisma = new PrismaClient();

async function main() {
  const filePath = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(process.cwd(), 'data', 'origin-urls.json');
  const origins = JSON.parse(fs.readFileSync(filePath, 'utf8')) as string[];
  if (!Array.isArray(origins)) {
    throw new Error('Origin file must be a JSON array of base URLs');
  }
  const maxRequests = cappedMax(Number(process.env.ORIGIN_SCAN_MAX_REQUESTS ?? origins.length * 2), 200);
  const report = await importOriginFiles({
    origins,
    fetchImpl: fetch,
    budget: new RequestBudget(maxRequests, Number(process.env.IMPORT_DELAY_MS ?? 1000)),
    save: (row) => upsertListing(listingDb(prisma), row),
  });
  console.log(JSON.stringify({ filePath, ...report }, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
