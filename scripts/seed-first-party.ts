import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import { toFirstPartyRow, type FirstPartyInput } from '../lib/importers/map';
import { listingDb, upsertListing } from '../lib/importers/persist';

export async function seedFirstPartyFromFile(filePath: string, prisma = new PrismaClient()) {
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as FirstPartyInput[];
  if (!Array.isArray(parsed)) {
    throw new Error('First-party file must be a JSON array');
  }
  let created = 0;
  let updated = 0;
  let skipped = 0;
  for (const input of parsed) {
    if (!input?.endpointUrl) {
      skipped += 1;
      continue;
    }
    const outcome = await upsertListing(listingDb(prisma), toFirstPartyRow(input));
    if (outcome === 'created') created += 1;
    else if (outcome === 'updated') updated += 1;
    else skipped += 1;
  }
  return { filePath, total: parsed.length, created, updated, skipped };
}

async function main() {
  const filePath = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(process.cwd(), 'data', 'first-party-routes.json');
  const prisma = new PrismaClient();
  try {
    const report = await seedFirstPartyFromFile(filePath, prisma);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
