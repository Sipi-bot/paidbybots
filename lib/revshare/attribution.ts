import { prisma } from '@/lib/db';
import { clientIpFromHeaders } from '@/lib/access-log';
import { hashClientIp } from '@/lib/ip-hash';
import type { ReferralChannel } from '@/lib/revshare/constants';
import type { PartnerRecord } from '@/lib/revshare/partners';
import { normalizeWallet } from '@/lib/revshare/wallets';

export type ReferralKind = 'proxy' | 'click';

export type ReferralContext = {
  channel: ReferralChannel;
  agentId?: string | null;
  headers: { get(name: string): string | null };
  now?: Date;
  /** Browser click versus proxied API call. Defaults to proxy. */
  kind?: ReferralKind;
  /** Our own verification traffic. Recorded, but never bound to a wallet. */
  isTest?: boolean;
};

/**
 * A hit is a test when the caller says so explicitly:
 * query pbb_test=1, header X-PaidByBots-Test: 1, or an attribution marker whose
 * campaign is "test" (pbb_<seller>_test_<nonce>).
 */
export function isTestReferral(input: {
  search?: URLSearchParams | null;
  headers: { get(name: string): string | null };
}): boolean {
  const flag = input.search?.get('pbb_test')?.trim().toLowerCase();
  if (flag === '1' || flag === 'true') return true;
  const header = input.headers.get('x-paidbybots-test')?.trim().toLowerCase();
  if (header === '1' || header === 'true') return true;
  const marker = input.headers.get('x-paidbybots-ref')?.trim().toLowerCase() ?? '';
  return /^pbb_[a-z0-9][a-z0-9-]*_test_[a-z0-9]{16,64}$/.test(marker);
}

function cleanAgentId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().slice(0, 120);
  return trimmed || null;
}

export async function recordReferralHit(
  partner: PartnerRecord,
  context: ReferralContext,
  wallet: string | null,
  listingId = partner.listingId
): Promise<void> {
  const now = context.now ?? new Date();
  const hashed = hashClientIp(clientIpFromHeaders(context.headers), now);
  const isTest = Boolean(context.isTest);
  await prisma.referralHit.create({
    data: {
      partnerId: partner.id,
      listingId,
      channel: context.channel,
      agentId: cleanAgentId(context.agentId),
      wallet: isTest ? null : wallet,
      hashedIp: hashed.hashedIp,
      userAgent: context.headers.get('user-agent')?.slice(0, 300) ?? null,
      paid: Boolean(wallet) && !isTest,
      kind: context.kind ?? 'proxy',
      isTest,
      createdAt: now,
    },
  });
}

export async function bindWalletAttribution(
  partner: PartnerRecord,
  wallet: string,
  context: ReferralContext
): Promise<{ firstReferralAt: Date; created: boolean }> {
  const normalized = normalizeWallet(wallet);
  if (!normalized) {
    throw new Error('Wallet must be an EVM address');
  }
  const now = context.now ?? new Date();
  const existing = await prisma.walletAttribution.findUnique({
    where: { partnerId_wallet: { partnerId: partner.id, wallet: normalized } },
  });
  if (existing) {
    await prisma.walletAttribution.update({
      where: { id: existing.id },
      data: {
        lastSeenAt: now,
        agentId: existing.agentId ?? cleanAgentId(context.agentId),
      },
    });
    return { firstReferralAt: existing.firstReferralAt, created: false };
  }
  const created = await prisma.walletAttribution.create({
    data: {
      partnerId: partner.id,
      wallet: normalized,
      firstReferralAt: now,
      firstChannel: context.channel,
      agentId: cleanAgentId(context.agentId),
      lastSeenAt: now,
    },
  });
  return { firstReferralAt: created.firstReferralAt, created: true };
}

export async function captureReferral(
  partner: PartnerRecord,
  context: ReferralContext,
  paymentWallet: string | null,
  listingId = partner.listingId
): Promise<void> {
  try {
    await recordReferralHit(partner, context, paymentWallet, listingId);
    if (paymentWallet && !context.isTest) {
      await bindWalletAttribution(partner, paymentWallet, context);
    }
  } catch (error) {
    console.error('Revshare attribution failed:', error instanceof Error ? error.message : error);
  }
}
