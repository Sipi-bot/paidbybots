import { prisma } from '@/lib/db';
import { siteOrigin } from '@/lib/discovery-docs';
import { KRISTO_PARTNER, NEXUS_PARTNER, REVSHARE_PARTNERS, SOORA_PARTNER } from '@/lib/revshare/constants';
import { normalizeWallet } from '@/lib/revshare/wallets';
import { discoveryAttribution } from '@/lib/attribution-spec';

export type PartnerRecord = {
  id: string;
  slug: string;
  name: string;
  listingId: string;
  endpointUrl: string;
  payTo: string;
  rate: string;
  startDate: Date;
  attributionWindowDays: number;
  payoutThresholdUsd: string;
  enabled: boolean;
  /** False when the seller has not agreed revshare terms. Missing means billable (legacy partners). */
  billable?: boolean;
  statementToken?: string | null;
};

export function referralUrl(listingId: string, origin = siteOrigin()): string {
  return `${origin}/r/${listingId}`;
}

export function listingHost(endpointUrl: string): string | null {
  try {
    return new URL(endpointUrl).host.toLowerCase();
  } catch {
    return null;
  }
}

export function partnerUsesHostScope(slug: string): boolean {
  return REVSHARE_PARTNERS.some(
    (partner) => partner.slug === slug && 'attributionScope' in partner && partner.attributionScope === 'host'
  );
}

export function listingMatchesPartner(
  listing: { id: string; endpointUrl: string },
  partner: { slug: string; listingId: string; endpointUrl: string }
): boolean {
  if (listing.id === partner.listingId || listing.endpointUrl === partner.endpointUrl) return true;
  if (!partnerUsesHostScope(partner.slug)) return false;
  const listingHostName = listingHost(listing.endpointUrl);
  const partnerHostName = listingHost(partner.endpointUrl);
  return Boolean(listingHostName && partnerHostName && listingHostName === partnerHostName);
}

async function findEnabledPartnerByHeroListingId(listingId: string): Promise<PartnerRecord | null> {
  return prisma.revsharePartner.findFirst({
    where: { listingId, enabled: true },
  });
}

export async function findEnabledPartnerByListingId(listingId: string): Promise<PartnerRecord | null> {
  const hero = await findEnabledPartnerByHeroListingId(listingId);
  if (hero) return hero;
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: { id: true, endpointUrl: true },
  });
  if (!listing) return null;
  return findPartnerForListing(listing);
}

export async function findEnabledPartnerByEndpoint(endpointUrl: string): Promise<PartnerRecord | null> {
  return prisma.revsharePartner.findFirst({
    where: { endpointUrl, enabled: true },
  });
}

export async function findEnabledPartnerBySlug(slug: string): Promise<PartnerRecord | null> {
  return prisma.revsharePartner.findFirst({
    where: { slug, enabled: true },
  });
}

export async function findPartnerForListing(listing: {
  id: string;
  endpointUrl: string;
}): Promise<PartnerRecord | null> {
  const exact =
    (await findEnabledPartnerByHeroListingId(listing.id)) ||
    (await findEnabledPartnerByEndpoint(listing.endpointUrl));
  if (exact) return exact;

  const host = listingHost(listing.endpointUrl);
  if (!host) return null;
  const partners = await prisma.revsharePartner.findMany({ where: { enabled: true } });
  return partners.find((partner) => listingMatchesPartner(listing, partner)) ?? null;
}

export function publicPartnerOffer(
  partner: PartnerRecord,
  origin = siteOrigin(),
  listingId = partner.listingId
) {
  return {
    revshare: true,
    referral_url: referralUrl(listingId, origin),
    partner: partner.slug,
    rate: partner.rate,
    start_date: partner.startDate.toISOString(),
    attribution_window_days: partner.attributionWindowDays,
    pay_to: normalizeWallet(partner.payTo),
    attribution: {
      ...discoveryAttribution(origin),
      status: 'pending_flagged_test',
      marker_issued_by: 'paidbybots_referral_or_mcp',
    },
    note:
      'Pay through referral_url or MCP call_service so PaidByBots can record the paying wallet. Direct seller calls are not attributable. PaidByBots never signs or custodies payment.',
  };
}

export { KRISTO_PARTNER, NEXUS_PARTNER, REVSHARE_PARTNERS, SOORA_PARTNER };
