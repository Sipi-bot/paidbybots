import { applyPayoutThreshold } from '@/lib/revshare/payout';
import { atomicToUsd, normalizeWallet, shareAtomic } from '@/lib/revshare/wallets';
import {
  inAttributionWindow,
  inStatementPeriod,
  isExcludedWallet,
} from '@/lib/revshare/window';

export type AttributedWallet = {
  wallet: string;
  firstReferralAt: Date;
  firstChannel: string;
  agentId?: string | null;
};

export type ChainTransfer = {
  txHash: string;
  logIndex: number;
  blockNumber: number;
  blockTime: Date;
  from: string;
  to: string;
  amountAtomic: bigint;
};

export type StatementLine = {
  txHash: string;
  logIndex: number;
  blockTime: string;
  payer: string;
  amountUsd: string;
  amountAtomic: string;
  firstReferralDate: string;
  firstChannel: string;
};

export type StatementInput = {
  partnerSlug: string;
  partnerName: string;
  payTo: string;
  rate: string;
  startDate: Date;
  windowDays: number;
  thresholdUsd: string;
  periodStart: Date;
  periodEnd: Date;
  rolloverInUsd: string;
  attributions: AttributedWallet[];
  transfers: ChainTransfer[];
  excludedWallets: Set<string>;
};

export type RevshareStatementResult = {
  partner: string;
  partnerName: string;
  payTo: string;
  rate: string;
  periodStart: string;
  periodEnd: string;
  windowDays: number;
  thresholdUsd: string;
  lines: StatementLine[];
  attributedCallCount: number;
  grossUsd: string;
  shareUsd: string;
  rolloverInUsd: string;
  payoutUsd: string;
  rolloverOutUsd: string;
  meetsThreshold: boolean;
  excludedTransferCount: number;
  unmatchedTransferCount: number;
};

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function buildRevshareStatement(input: StatementInput): RevshareStatementResult {
  const payTo = normalizeWallet(input.payTo);
  const byWallet = new Map<string, AttributedWallet>();
  for (const row of input.attributions) {
    const wallet = normalizeWallet(row.wallet);
    if (!wallet) continue;
    const existing = byWallet.get(wallet);
    if (!existing || row.firstReferralAt < existing.firstReferralAt) {
      byWallet.set(wallet, { ...row, wallet });
    }
  }

  const lines: StatementLine[] = [];
  let excludedTransferCount = 0;
  let unmatchedTransferCount = 0;
  let grossAtomic = BigInt(0);
  const seen = new Set<string>();

  const transfers = [...input.transfers].sort((a, b) => {
    const time = a.blockTime.getTime() - b.blockTime.getTime();
    if (time !== 0) return time;
    return a.logIndex - b.logIndex;
  });

  for (const transfer of transfers) {
    const key = `${transfer.txHash.toLowerCase()}:${transfer.logIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const from = normalizeWallet(transfer.from);
    const to = normalizeWallet(transfer.to);
    if (!from || !to || !payTo || to !== payTo) {
      unmatchedTransferCount += 1;
      continue;
    }
    if (transfer.blockTime < input.startDate) {
      unmatchedTransferCount += 1;
      continue;
    }
    if (!inStatementPeriod(transfer.blockTime, input.periodStart, input.periodEnd)) {
      continue;
    }
    if (isExcludedWallet(from, input.excludedWallets) || from === payTo) {
      excludedTransferCount += 1;
      continue;
    }
    const attribution = byWallet.get(from);
    if (!attribution) {
      unmatchedTransferCount += 1;
      continue;
    }
    if (!inAttributionWindow(transfer.blockTime, attribution.firstReferralAt, input.windowDays)) {
      unmatchedTransferCount += 1;
      continue;
    }

    grossAtomic += transfer.amountAtomic;
    lines.push({
      txHash: transfer.txHash.toLowerCase(),
      logIndex: transfer.logIndex,
      blockTime: transfer.blockTime.toISOString(),
      payer: from,
      amountUsd: atomicToUsd(transfer.amountAtomic),
      amountAtomic: transfer.amountAtomic.toString(),
      firstReferralDate: attribution.firstReferralAt.toISOString(),
      firstChannel: attribution.firstChannel,
    });
  }

  const share = shareAtomic(grossAtomic, input.rate);
  const grossUsd = atomicToUsd(grossAtomic);
  const shareUsd = atomicToUsd(share);
  const payout = applyPayoutThreshold(shareUsd, input.rolloverInUsd, input.thresholdUsd);

  return {
    partner: input.partnerSlug,
    partnerName: input.partnerName,
    payTo: payTo ?? input.payTo.toLowerCase(),
    rate: input.rate,
    periodStart: input.periodStart.toISOString(),
    periodEnd: input.periodEnd.toISOString(),
    windowDays: input.windowDays,
    thresholdUsd: input.thresholdUsd,
    lines,
    attributedCallCount: lines.length,
    grossUsd,
    shareUsd,
    rolloverInUsd: input.rolloverInUsd,
    payoutUsd: payout.payoutUsd,
    rolloverOutUsd: payout.rolloverOutUsd,
    meetsThreshold: payout.meetsThreshold,
    excludedTransferCount,
    unmatchedTransferCount,
  };
}

export function statementToCsv(statement: RevshareStatementResult): string {
  const header = [
    'tx_hash',
    'block_time',
    'payer',
    'amount_usdc',
    'first_referral_date',
    'first_channel',
  ];
  const rows = statement.lines.map((line) =>
    [
      line.txHash,
      line.blockTime,
      line.payer,
      line.amountUsd,
      line.firstReferralDate,
      line.firstChannel,
    ]
      .map(csvEscape)
      .join(',')
  );
  const totals = [
    '',
    `partner,${csvEscape(statement.partner)}`,
    `period_start,${statement.periodStart}`,
    `period_end,${statement.periodEnd}`,
    `gross_usdc,${statement.grossUsd}`,
    `rate,${statement.rate}`,
    `share_usdc,${statement.shareUsd}`,
    `rollover_in_usdc,${statement.rolloverInUsd}`,
    `threshold_usdc,${statement.thresholdUsd}`,
    `payout_usdc,${statement.payoutUsd}`,
    `rollover_out_usdc,${statement.rolloverOutUsd}`,
    `attributed_calls,${statement.attributedCallCount}`,
  ];
  return [header.join(','), ...rows, ...totals].join('\n') + '\n';
}
