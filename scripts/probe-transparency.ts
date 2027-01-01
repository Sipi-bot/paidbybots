/**
 * One-off unpaid transparency probe pass (declared terms vs live 402).
 * Run: npx tsx scripts/probe-transparency.ts [batch] [concurrency]
 * Writes only price-transparency fields. Never pays.
 */
import { PrismaClient } from '@prisma/client';
import { runTransparencyPass } from '../lib/transparency-pass';

const prisma = new PrismaClient();

async function main() {
  const batch = Number(process.argv[2] ?? '400');
  const concurrency = Number(process.argv[3] ?? '8');
  const report = await runTransparencyPass(
    prisma as unknown as Parameters<typeof runTransparencyPass>[0],
    { batch, concurrency }
  );
  console.log(JSON.stringify({ probed: report.probed, match: report.match, mismatch: report.mismatch, noLive402: report.noLive402 }, null, 2));
  for (const row of report.mismatches) {
    console.log(JSON.stringify(row));
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
