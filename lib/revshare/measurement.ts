import { randomBytes } from 'crypto';
import { prisma } from '@/lib/db';
import { findPartnerForListing, listingHost, type PartnerRecord } from '@/lib/revshare/partners';
import { normalizeWallet } from '@/lib/revshare/wallets';
import { operatorWallets } from '@/lib/revshare/exclusions';
import { captureReferral, type ReferralContext } from '@/lib/revshare/attribution';

export type ReferralListing = {
  id: string;
  endpointUrl: string;
  verified402: boolean;
  payTo: string | null;
  operatorType: string;
  name?: string | null;
};

const listingSelect = {
  id: true,
  endpointUrl: true,
  verified402: true,
  payTo: true,
  operatorType: true,
  name: true,
} as const;

export async function loadReferralListing(listingId: string): Promise<ReferralListing | null> {
  return prisma.listing.findUnique({ where: { id: listingId }, select: listingSelect });
}

function measurementSlug(listing: ReferralListing): string {
  const payTo = normalizeWallet(listing.payTo);
  if (payTo) return `m-${payTo.slice(2)}`;
  const host = listingHost(listing.endpointUrl) ?? listing.id;
  const safe = host.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'unknown';
  return `h-${safe}`;
}

function isOperatorPayTo(payTo: string | null): boolean {
  const normalized = normalizeWallet(payTo);
  if (!normalized) return false;
  return operatorWallets().some((wallet) => normalizeWallet(wallet) === normalized);
}

/**
 * Resolve the revshare partner for a listing, or create a measurement-only
 * seller record. Measurement records are enabled so /r and MCP can log them,
 * but billable=false so the 15% due stays 0 until written terms exist.
 *
 * First-party listings and listings paid to our own wallets are not tracked.
 */
export async function resolveReferralPartner(listing: ReferralListing): Promise<PartnerRecord | null> {
  if (!listing.verified402) return null;
  if (listing.operatorType === 'first_party') return null;
  if (isOperatorPayTo(listing.payTo)) return null;

  const existing = await findPartnerForListing(listing);
  if (existing) return existing;

  const payTo = normalizeWallet(listing.payTo);
  if (payTo) {
    const byPayTo = await prisma.revsharePartner.findFirst({
      where: { payTo, enabled: true },
    });
    if (byPayTo) return byPayTo;
  }

  const slug = measurementSlug(listing);
  const found = await prisma.revsharePartner.findUnique({ where: { slug } });
  if (found) return found.enabled ? found : null;

  try {
    return await prisma.revsharePartner.create({
      data: {
        slug,
        name: listing.name?.slice(0, 120) || listingHost(listing.endpointUrl) || slug,
        listingId: listing.id,
        endpointUrl: listing.endpointUrl,
        payTo: payTo ?? '',
        rate: '0.15',
        startDate: new Date(),
        attributionWindowDays: 30,
        payoutThresholdUsd: '10',
        enabled: true,
        billable: false,
        statementToken: randomBytes(24).toString('hex'),
      },
    });
  } catch {
    const raced = await prisma.revsharePartner.findUnique({ where: { slug } });
    return raced?.enabled ? raced : null;
  }
}

export async function ensureStatementToken(partnerId: string, current?: string | null): Promise<string> {
  if (current) return current;
  const token = randomBytes(24).toString('hex');
  const updated = await prisma.revsharePartner.update({
    where: { id: partnerId },
    data: { statementToken: token },
    select: { statementToken: true },
  });
  return updated.statementToken ?? token;
}

/** Record a browser outbound click. Clicks never carry a payer wallet. */
export async function recordOutboundReferralClick(
  listingId: string,
  context: ReferralContext
): Promise<void> {
  try {
    const listing = await loadReferralListing(listingId);
    if (!listing) return;
    const partner = await resolveReferralPartner(listing);
    if (!partner) return;
    await captureReferral(
      partner,
      { ...context, channel: 'click', kind: 'click' },
      null,
      listing.id
    );
  } catch (error) {
    console.error('Outbound referral click failed:', error instanceof Error ? error.message : error);
  }
}

export function referralPath(listingId: string): string {
  return `/r/${listingId}`;
}
