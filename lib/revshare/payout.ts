import { atomicToUsd, usdToAtomic } from '@/lib/revshare/wallets';

export type PayoutDecision = {
  totalUsd: string;
  payoutUsd: string;
  rolloverOutUsd: string;
  meetsThreshold: boolean;
};

export function applyPayoutThreshold(
  shareUsd: string,
  rolloverInUsd: string,
  thresholdUsd: string
): PayoutDecision {
  const total = usdToAtomic(shareUsd) + usdToAtomic(rolloverInUsd);
  const threshold = usdToAtomic(thresholdUsd);
  const meetsThreshold = total >= threshold && total > BigInt(0);
  return {
    totalUsd: atomicToUsd(total),
    payoutUsd: meetsThreshold ? atomicToUsd(total) : '0',
    rolloverOutUsd: meetsThreshold ? '0' : atomicToUsd(total),
    meetsThreshold,
  };
}
