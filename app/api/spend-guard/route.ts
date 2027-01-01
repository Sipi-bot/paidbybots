import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { isHeldCheckStatus, isHeldPayTo } from '@/lib/payto-guard';

/**
 * Agent-side spend guard (pre-pay verdict): an agent that is about to pay an
 * x402 route asks us first. We answer from catalog truth, free of charge:
 * is the route listed, is it verified 402, is it held, and does its price fit
 * the agent's per-call budget. Reciprocity utility: it costs sellers nothing
 * and keeps buyer agents inside the catalog.
 */

const cors = {
  'ACCESS-CONTROL-ALLOW-ORIGIN': '*',
  'ACCESS-CONTROL-ALLOW-METHODS': 'POST, OPTIONS',
  'ACCESS-CONTROL-ALLOW-HEADERS': 'Content-Type',
  'ACCESS-CONTROL-EXPOSE-HEADERS': 'PAYMENT-REQUIRED, PAYMENT-RESPONSE',
};

export type SpendGuardInput = {
  route?: unknown;
  budgetUsd?: unknown;
};

export type SpendGuardVerdict = {
  verdict: 'allow' | 'block';
  reasons: string[];
  route: string | null;
  listed: boolean;
  verified402: boolean | null;
  held: boolean | null;
  priceUsd: string | null;
  network: string | null;
  payTo: string | null;
  budgetUsd: number | null;
  advice: string[];
};

export function normalizeRoute(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return `${url.protocol}//${url.host}${url.pathname}`;
  } catch {
    return null;
  }
}

export type GuardListing = {
  endpointUrl: string;
  verified402: boolean;
  checkStatus: string;
  priceUsd: string | null;
  network: string | null;
  payTo: string | null;
};

export function decideGuard(
  input: SpendGuardInput,
  listing: GuardListing | null,
  budgetUsd: number | null
): SpendGuardVerdict {
  const route = normalizeRoute(input.route);
  const reasons: string[] = [];
  const advice: string[] = [
    'Verify the 402 challenge yourself before paying: the unpaid request must return a parseable payment-required header.',
    'After settlement, require a settlement response header or receipt before accepting the result.',
  ];

  if (!route) {
    return {
      verdict: 'block',
      reasons: ['route must be a valid http(s) URL'],
      route: null,
      listed: false,
      verified402: null,
      held: null,
      priceUsd: null,
      network: null,
      payTo: null,
      budgetUsd,
      advice,
    };
  }

  if (!listing) {
    return {
      verdict: 'block',
      reasons: ['route is not listed in the paidbybots catalog; no verified truth available'],
      route,
      listed: false,
      verified402: null,
      held: null,
      priceUsd: null,
      network: null,
      payTo: null,
      budgetUsd,
      advice,
    };
  }

  const held = isHeldCheckStatus(listing.checkStatus) || isHeldPayTo(listing.payTo);
  const price = listing.priceUsd !== null ? Number.parseFloat(listing.priceUsd) : Number.NaN;
  if (held) reasons.push('listing is held by the catalog operator; payTo failed a safety check');
  if (!listing.verified402 || listing.checkStatus !== 'valid') {
    reasons.push('listing is not currently verified 402');
  }
  if (budgetUsd !== null && Number.isFinite(price) && price > budgetUsd) {
    reasons.push(`price ${listing.priceUsd} USDC exceeds budget ${budgetUsd} USDC`);
  }

  if (reasons.length === 0) {
    if (Number.isFinite(price)) {
      advice.unshift(`Price last seen ${listing.priceUsd} USDC on ${listing.network}; treat it as an upper bound.`);
    }
    return {
      verdict: 'allow',
      reasons: [],
      route,
      listed: true,
      verified402: listing.verified402,
      held,
      priceUsd: listing.priceUsd,
      network: listing.network,
      payTo: listing.payTo,
      budgetUsd,
      advice,
    };
  }

  return {
    verdict: 'block',
    reasons,
    route,
    listed: true,
    verified402: listing.verified402,
    held,
    priceUsd: listing.priceUsd,
    network: listing.network,
    payTo: listing.payTo,
    budgetUsd,
    advice,
  };
}

export async function POST(request: NextRequest) {
  let raw: unknown = {};
  try {
    raw = await request.json();
  } catch {
    raw = {};
  }
  const input = (raw && typeof raw === 'object' ? raw : {}) as SpendGuardInput;
  const route = normalizeRoute(input.route);
  if (!route) {
    return NextResponse.json({ error: 'route must be a valid http(s) URL' }, { status: 400, headers: cors });
  }
  const budgetUsd =
    typeof input.budgetUsd === 'number' && Number.isFinite(input.budgetUsd) && input.budgetUsd >= 0
      ? input.budgetUsd
      : null;

  const listing = await prisma.listing.findUnique({
    where: { endpointUrl: route },
    select: {
      endpointUrl: true,
      verified402: true,
      checkStatus: true,
      priceUsd: true,
      network: true,
      payTo: true,
    },
  });

  const verdict = decideGuard(
    input,
    listing
      ? {
          endpointUrl: listing.endpointUrl,
          verified402: Boolean(listing.verified402),
          checkStatus: listing.checkStatus ?? '',
          priceUsd: listing.priceUsd,
          network: listing.network,
          payTo: listing.payTo,
        }
      : null,
    budgetUsd
  );
  return NextResponse.json(verdict, {
    headers: { ...cors, 'CACHE-CONTROL': 'no-store' },
  });
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}
