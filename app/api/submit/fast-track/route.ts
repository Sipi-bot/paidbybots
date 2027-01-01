import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { siteOrigin } from '@/lib/discovery-docs';
import {
  createFastTrackHandler,
  FAST_TRACK_TALLY_ID,
  type FastTrackOutcome,
  settleFastTrackPayment,
} from '@/lib/fast-track';
import { originDiscovery } from '@/lib/origin-discovery';
import { probeX402Endpoint } from '@/lib/x402-probe';
import {
  checkBasePayTo,
  fetchAfgPlanted,
  makeGetCode,
} from '@/lib/payto-guard';

const cors = {
  'ACCESS-CONTROL-ALLOW-ORIGIN': '*',
  'ACCESS-CONTROL-ALLOW-METHODS': 'POST, OPTIONS',
  'ACCESS-CONTROL-ALLOW-HEADERS': 'Content-Type, PAYMENT-SIGNATURE, X-PAYMENT',
  'ACCESS-CONTROL-EXPOSE-HEADERS': 'PAYMENT-REQUIRED, PAYMENT-RESPONSE',
};

// The POST body may carry an OPTIONAL seller INFO answer `payToChangeable`
// ('yes' | 'no' | 'unknown') to "Can you change your payTo without
// re-registering?". It is stored on the listing (lib/payto-portability.ts)
// and never blocks the listing or surfaces as a warning.
const handle = createFastTrackHandler({
  resourceUrl: `${siteOrigin()}/api/submit/fast-track`,
  findListing: (endpointUrl) =>
    prisma.listing.findUnique({ where: { endpointUrl }, select: { id: true, verified402: true } }),
  createListing: (data) =>
    prisma.listing.create({
      data: { ...data, checkReport: JSON.parse(JSON.stringify(data.checkReport)) as Prisma.InputJsonValue },
    }),
  updateListing: (id, data) =>
    prisma.listing.update({
      where: { id },
      data: { ...data, checkReport: JSON.parse(JSON.stringify(data.checkReport)) as Prisma.InputJsonValue },
    }),
  probe: probeX402Endpoint,
  discover: (endpointUrl) => originDiscovery(new URL(endpointUrl).origin),
  checkPayTo: (payTo) => checkBasePayTo(payTo, { getCode: makeGetCode(), afgPlanted: (address) => fetchAfgPlanted(address) }),
  settle: settleFastTrackPayment,
  record: (outcome: FastTrackOutcome) =>
    prisma.fastTrackTally.upsert({
      where: { id: FAST_TRACK_TALLY_ID },
      create: {
        id: FAST_TRACK_TALLY_ID,
        paid: 1,
        listed: outcome === 'listed' ? 1 : 0,
        rejected: outcome === 'rejected' ? 1 : 0,
      },
      update: {
        paid: { increment: 1 },
        listed: outcome === 'listed' ? { increment: 1 } : undefined,
        rejected: outcome === 'rejected' ? { increment: 1 } : undefined,
      },
    }).then(() => undefined),
});

export async function POST(request: NextRequest) {
  return handle(request);
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}
