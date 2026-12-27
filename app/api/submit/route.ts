import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { createFreeSubmitHandler } from '@/lib/free-submit';
import { sellerSubmissionProbeQueueWhere } from '@/lib/probe-queue';
import { recheckConfig } from '@/lib/recheck';
import { verifyFeaturedPayment } from '@/lib/x402-probe';

const rateLimits = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const limit = rateLimits.get(ip);

  if (!limit || now > limit.resetAt) {
    rateLimits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW });
    return true;
  }

  if (limit.count >= MAX_REQUESTS_PER_WINDOW) {
    return false;
  }

  limit.count++;
  return true;
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0] || request.headers.get('x-real-ip') || 'unknown';
  if (!checkRateLimit(ip)) {
    return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
  }

  const handle = createFreeSubmitHandler({
    countAhead: () => prisma.listing.count({ where: sellerSubmissionProbeQueueWhere() }),
    findListing: (endpointUrl) =>
      prisma.listing.findUnique({
        where: { endpointUrl },
        select: { id: true, verified402: true, checkStatus: true, listingKind: true },
      }),
    createListing: (data) => prisma.listing.create({ data }),
    requeueListing: (id, data) =>
      prisma.listing.update({
        where: { id },
        data,
        select: { id: true, endpointUrl: true, verified402: true, sponsored: true },
      }),
    batchSize: recheckConfig().newBatch,
    featuredEnabled: process.env.ENABLE_FEATURED === 'true',
    verifyFeatured: async (txHash) => {
      const featuredPayTo = process.env.FEATURED_PAY_TO_ADDRESS;
      const featuredPrice = process.env.FEATURED_PRICE || '0.25';
      if (!featuredPayTo || featuredPayTo === '0x0000000000000000000000000000000000000000') {
        return { valid: false, message: 'Featured listings are not configured yet', status: 500 };
      }
      const payment = await verifyFeaturedPayment(txHash, featuredPayTo, featuredPrice, prisma);
      return { valid: payment.valid, message: payment.message, status: 400 };
    },
  });

  try {
    return await handle(request);
  } catch (error) {
    console.error('Submission error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
