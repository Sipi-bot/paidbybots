// Production deploy step: persist live seller prices and missing metadata for
// public third-party 402.com.tr listings. Does not change wallets or visibility.
import { PrismaClient } from '@prisma/client';
import { persistSellerRefresh } from '../lib/seller-live-refresh';

async function main(): Promise<void> {
  if (process.env.VERCEL_ENV === 'preview') {
    console.log('402.com.tr refresh skipped in preview');
    return;
  }
  const prisma = new PrismaClient();
  try {
    const report = await persistSellerRefresh({ listing: prisma.listing } as unknown as Parameters<typeof persistSellerRefresh>[0]);
    console.log('402.com.tr refresh:', JSON.stringify(report));
    // Failed live reads leave the rows pending; discovery reads the live price
    // and the recheck cron retries. A seller outage does not block the deploy.
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('402.com.tr refresh failed:', error);
  process.exit(1);
});
