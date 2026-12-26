import { PrismaClient } from '@prisma/client';
import { retagX402ListServiceRoots, unverifyTestnetListings } from '../lib/importers/retag';

const prisma = new PrismaClient();

async function main() {
  const db = prisma as unknown as Parameters<typeof retagX402ListServiceRoots>[0] & Parameters<typeof unverifyTestnetListings>[0];
  const retaggedServiceRoots = await retagX402ListServiceRoots(db);
  const unverifiedTestnets = await unverifyTestnetListings(db);
  console.log(JSON.stringify({ retaggedServiceRoots, unverifiedTestnets }));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
