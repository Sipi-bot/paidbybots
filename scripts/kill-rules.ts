import { PrismaClient } from '@prisma/client';
import { getKillRuleMetrics, type StatsDb } from '../lib/stats';

const prisma = new PrismaClient();

async function main() {
  const metrics = await getKillRuleMetrics(prisma as unknown as StatsDb);
  console.log(JSON.stringify(metrics, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
