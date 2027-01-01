// Deploy-time payTo hold (runs in the prod vercel-build step, after
// `prisma migrate deploy`, before `next build`). Idempotent: re-running
// rewrites the same held fields and logs the same listing ids. Never deletes
// rows. DATABASE_URL comes from the Vercel environment; nothing else here.
import { PrismaClient } from '@prisma/client';
import { applyPayToHoldlist, type PayToGuardListingDb } from '../lib/payto-guard';

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const held = await applyPayToHoldlist(prisma.listing as unknown as PayToGuardListingDb);
    console.log(`payTo holdlist applied: ${held.length} listing(s) held`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('apply-payto-holdlist failed:', error);
  process.exit(1);
});
