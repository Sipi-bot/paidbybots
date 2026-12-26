import { prisma } from '@/lib/db';
import { fetchUsdcTransfersToPayTo } from '@/lib/revshare/chain';
import { buildExclusionSet } from '@/lib/revshare/exclusions';
import type { PartnerRecord } from '@/lib/revshare/partners';
import {
  buildRevshareStatement,
  type ChainTransfer,
  type RevshareStatementResult,
} from '@/lib/revshare/statement';
import { clipPeriodToStart, parseUtcDayEnd, parseUtcDayStart } from '@/lib/revshare/window';

export async function loadPartnerStatementInputs(partner: PartnerRecord, fromDay: string, toDay: string) {
  const clippedFrom = clipPeriodToStart(fromDay, partner.startDate);
  const periodStart = parseUtcDayStart(clippedFrom);
  const periodEnd = parseUtcDayEnd(toDay);
  if (periodEnd < periodStart) {
    throw new Error('Statement period ends before it starts');
  }

  const [attributions, exclusions, previous] = await Promise.all([
    prisma.walletAttribution.findMany({ where: { partnerId: partner.id } }),
    prisma.revshareExclusion.findMany({
      where: { OR: [{ partnerId: partner.id }, { partnerId: null }] },
    }),
    prisma.revshareStatement.findFirst({
      where: { partnerId: partner.id, periodEnd: { lt: periodStart } },
      orderBy: { periodEnd: 'desc' },
    }),
  ]);

  return {
    periodStart,
    periodEnd,
    attributions,
    excludedWallets: buildExclusionSet({
      payTo: partner.payTo,
      extra: exclusions.map((row) => row.wallet),
    }),
    rolloverInUsd: previous?.rolloverOutUsd ?? '0',
  };
}

export async function generatePartnerStatement(input: {
  partner: PartnerRecord;
  fromDay: string;
  toDay: string;
  transfers?: ChainTransfer[];
  persist?: boolean;
}): Promise<RevshareStatementResult> {
  const loaded = await loadPartnerStatementInputs(input.partner, input.fromDay, input.toDay);
  const transfers =
    input.transfers ??
    (await fetchUsdcTransfersToPayTo({
      payTo: input.partner.payTo,
      from: loaded.periodStart < input.partner.startDate ? input.partner.startDate : loaded.periodStart,
      to: loaded.periodEnd,
    }));

  const statement = buildRevshareStatement({
    partnerSlug: input.partner.slug,
    partnerName: input.partner.name,
    payTo: input.partner.payTo,
    rate: input.partner.rate,
    startDate: input.partner.startDate,
    windowDays: input.partner.attributionWindowDays,
    thresholdUsd: input.partner.payoutThresholdUsd,
    periodStart: loaded.periodStart,
    periodEnd: loaded.periodEnd,
    rolloverInUsd: loaded.rolloverInUsd,
    attributions: loaded.attributions.map((row) => ({
      wallet: row.wallet,
      firstReferralAt: row.firstReferralAt,
      firstChannel: row.firstChannel,
      agentId: row.agentId,
    })),
    transfers,
    excludedWallets: loaded.excludedWallets,
  });

  if (input.persist) {
    await prisma.revshareStatement.upsert({
      where: {
        partnerId_periodStart_periodEnd: {
          partnerId: input.partner.id,
          periodStart: loaded.periodStart,
          periodEnd: loaded.periodEnd,
        },
      },
      create: {
        partnerId: input.partner.id,
        periodStart: loaded.periodStart,
        periodEnd: loaded.periodEnd,
        grossUsd: statement.grossUsd,
        shareUsd: statement.shareUsd,
        rolloverInUsd: statement.rolloverInUsd,
        payoutUsd: statement.payoutUsd,
        rolloverOutUsd: statement.rolloverOutUsd,
        payloadJson: statement,
      },
      update: {
        grossUsd: statement.grossUsd,
        shareUsd: statement.shareUsd,
        rolloverInUsd: statement.rolloverInUsd,
        payoutUsd: statement.payoutUsd,
        rolloverOutUsd: statement.rolloverOutUsd,
        payloadJson: statement,
      },
    });
  }

  return statement;
}
