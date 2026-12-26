import { PrismaClient } from '@prisma/client';
import { rowsFromNohumansText } from '../lib/importers/fetch';
import { planNohumansRestoration } from '../lib/importers/restore-nohumans';
import { IMPORT_USER_AGENT } from '../lib/importers/policy';

const prisma = new PrismaClient();

async function main() {
  const response = await fetch('https://api.nohumans.directory/v1/export', {
    headers: { 'User-Agent': IMPORT_USER_AGENT, Accept: 'application/json' },
  });
  if (!response.ok) {
    console.log(JSON.stringify({ restored: 0, annotated: 0, skipped: `nohumans export HTTP ${response.status}` }));
    return;
  }
  const text = await response.text();
  const { rows } = rowsFromNohumansText(text, 5000);
  const listings = await prisma.listing.findMany({
    where: { source: 'x402_list' },
    select: {
      id: true,
      endpointUrl: true,
      source: true,
      sourceLicense: true,
      sourceUrl: true,
      additionalSources: true,
    },
  });
  const plan = planNohumansRestoration(listings, rows);
  for (const patch of [...plan.restore, ...plan.annotate]) {
    await prisma.listing.update({
      where: { id: patch.id },
      data: {
        source: patch.source,
        sourceLicense: patch.sourceLicense,
        sourceUrl: patch.sourceUrl,
        additionalSources: patch.additionalSources,
      },
    });
  }
  console.log(JSON.stringify({ restored: plan.restore.length, annotated: plan.annotate.length }));
}

main()
  .catch((error) => {
    console.log(JSON.stringify({ restored: 0, annotated: 0, skipped: error instanceof Error ? error.message : 'restore failed' }));
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
