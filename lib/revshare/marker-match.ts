import { applyPayoutThreshold } from '@/lib/revshare/payout';
import { atomicToUsd, normalizeWallet, shareAtomic } from '@/lib/revshare/wallets';
import { isExcludedWallet } from '@/lib/revshare/window';
import type { ChainTransfer, StatementLine } from '@/lib/revshare/statement';

export const ATTRIBUTION_MODE_WALLET_WINDOW = 'wallet_window' as const;
export const ATTRIBUTION_MODE_MARKER_LOG_MATCH = 'marker_log_match' as const;

export type RevshareAttributionMode =
  | typeof ATTRIBUTION_MODE_WALLET_WINDOW
  | typeof ATTRIBUTION_MODE_MARKER_LOG_MATCH;

export type IssuedMarkerRecord = {
  marker: string;
  isTest?: boolean;
  issuedAt: Date;
};

export type SellerLogEntry = {
  marker: string;
  txHash: string;
  route?: string | null;
  amountAtomic?: string | null;
  occurredAt?: Date | null;
};

export type MarkerStatementInput = {
  partnerSlug: string;
  partnerName: string;
  payTo: string;
  rate: string;
  startDate: Date;
  endDate?: Date | null;
  testPassedAt?: Date | null;
  thresholdUsd: string;
  periodStart: Date;
  periodEnd: Date;
  rolloverInUsd: string;
  issuedMarkers: IssuedMarkerRecord[];
  sellerLogs: SellerLogEntry[];
  transfers: ChainTransfer[];
  excludedWallets: Set<string>;
};

export type MarkerMatchSkipReason =
  | 'missing_marker_or_tx'
  | 'test_marker'
  | 'unknown_or_foreign_marker'
  | 'duplicate_marker'
  | 'duplicate_tx'
  | 'tx_not_settled_on_chain'
  | 'wrong_payto_or_network'
  | 'wrong_payer'
  | 'wrong_amount'
  | 'excluded_wallet'
  | 'outside_period'
  | 'before_start_or_test'
  | 'after_end';

export type MarkerStatementResult = {
  partner: string;
  partnerName: string;
  payTo: string;
  rate: string;
  attributionMode: typeof ATTRIBUTION_MODE_MARKER_LOG_MATCH;
  periodStart: string;
  periodEnd: string;
  thresholdUsd: string;
  lines: StatementLine[];
  attributedCallCount: number;
  grossUsd: string;
  shareUsd: string;
  rolloverInUsd: string;
  payoutUsd: string;
  rolloverOutUsd: string;
  meetsThreshold: boolean;
  candidateTransferCount: number;
  skipped: Record<MarkerMatchSkipReason, number>;
};

const MARKER_REGEX = /^pbb_([a-z0-9][a-z0-9-]{0,47})_([a-z0-9][a-z0-9-]{0,47})_([a-z0-9]{16,64})$/i;

export function parseIssuedMarker(raw: string): {
  sellerSlug: string;
  campaign: string;
  nonce: string;
  isTest: boolean;
} | null {
  const trimmed = raw.trim();
  const m = MARKER_REGEX.exec(trimmed);
  if (!m) return null;
  const sellerSlug = m[1].toLowerCase();
  const campaign = m[2].toLowerCase();
  const nonce = m[3].toLowerCase();
  return {
    sellerSlug,
    campaign,
    nonce,
    isTest: campaign === 'test',
  };
}

function normTxHash(tx: string): string {
  return tx.trim().toLowerCase();
}

export function parseSellerLogCsv(csv: string): SellerLogEntry[] {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idx = {
    marker: header.indexOf('marker'),
    txHash: header.findIndex((h) => h === 'tx_hash' || h === 'txhash' || h === 'tx'),
    route: header.indexOf('route'),
    amount: header.findIndex((h) => h === 'amount' || h === 'amount_usdc' || h === 'amountatomic'),
    time: header.findIndex((h) => h === 'time' || h === 'timestamp' || h === 'occurred_at'),
  };
  if (idx.marker === -1 || idx.txHash === -1) {
    throw new Error('CSV must include marker and tx_hash columns');
  }
  const out: SellerLogEntry[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const marker = cols[idx.marker] ?? '';
    const txHash = cols[idx.txHash] ?? '';
    const route = idx.route >= 0 ? cols[idx.route] || null : null;
    const amountAtomic = idx.amount >= 0 ? cols[idx.amount] || null : null;
    const rawTime = idx.time >= 0 ? cols[idx.time] || '' : '';
    const occurredAt = rawTime ? new Date(rawTime) : null;
    out.push({
      marker,
      txHash,
      route,
      amountAtomic,
      occurredAt: occurredAt && !Number.isNaN(occurredAt.getTime()) ? occurredAt : null,
    });
  }
  return out;
}

/**
 * Pure marker-log-match settlement calculator.
 * - Only counts rows where:
 *   1) marker was issued by PaidByBots for THIS partner slug
 *   2) marker is not a test marker (campaign !== 'test')
 *   3) txHash is settled on Base USDC to partner payTo, matching payer & amount
 *   4) txHash is inside statement period, >= startDate, >= testPassedAt (if set), <= endDate (if set)
 *   5) payer is not excluded
 *   6) neither marker nor txHash has been counted already
 */
export function buildMarkerMatchedStatement(
  input: MarkerStatementInput
): MarkerStatementResult {
  const payTo = normalizeWallet(input.payTo);
  const skipped: Record<MarkerMatchSkipReason, number> = {
    missing_marker_or_tx: 0,
    test_marker: 0,
    unknown_or_foreign_marker: 0,
    duplicate_marker: 0,
    duplicate_tx: 0,
    tx_not_settled_on_chain: 0,
    wrong_payto_or_network: 0,
    wrong_payer: 0,
    wrong_amount: 0,
    excluded_wallet: 0,
    outside_period: 0,
    before_start_or_test: 0,
    after_end: 0,
  };

  const transferByTx = new Map<string, ChainTransfer>();
  for (const tx of input.transfers) {
    const hash = normTxHash(tx.txHash);
    if (!hash) continue;
    // Only Base USDC transfers to payTo are eligible
    const to = normalizeWallet(tx.to);
    if (!payTo || to !== payTo) {
      continue;
    }
    if (!transferByTx.has(hash)) {
      transferByTx.set(hash, tx);
    }
  }

  const issuedByMarker = new Map<string, IssuedMarkerRecord>();
  for (const rec of input.issuedMarkers) {
    const key = rec.marker.trim().toLowerCase();
    if (key) issuedByMarker.set(key, rec);
  }

  const effectiveFloor = input.testPassedAt && input.testPassedAt > input.startDate
    ? input.testPassedAt
    : input.startDate;

  const seenMarkers = new Set<string>();
  const seenTx = new Set<string>();
  const lines: StatementLine[] = [];
  let grossAtomic = BigInt(0);

  for (const entry of input.sellerLogs) {
    const rawMarker = (entry.marker || '').trim();
    const rawTx = (entry.txHash || '').trim();
    if (!rawMarker || !rawTx) {
      skipped.missing_marker_or_tx += 1;
      continue;
    }

    const parsed = parseIssuedMarker(rawMarker);
    if (!parsed) {
      skipped.unknown_or_foreign_marker += 1;
      continue;
    }
    if (parsed.isTest) {
      skipped.test_marker += 1;
      continue;
    }
    if (parsed.sellerSlug !== input.partnerSlug.toLowerCase()) {
      skipped.unknown_or_foreign_marker += 1;
      continue;
    }

    const markerKey = rawMarker.toLowerCase();
    const issued = issuedByMarker.get(markerKey);
    if (!issued) {
      skipped.unknown_or_foreign_marker += 1;
      continue;
    }
    if (issued.isTest) {
      skipped.test_marker += 1;
      continue;
    }

    const txKey = normTxHash(rawTx);
    if (seenMarkers.has(markerKey)) {
      skipped.duplicate_marker += 1;
      continue;
    }
    if (seenTx.has(txKey)) {
      skipped.duplicate_tx += 1;
      continue;
    }

    const tx = transferByTx.get(txKey);
    if (!tx) {
      // Check if tx exists on chain with wrong payTo or simply not found
      skipped.tx_not_settled_on_chain += 1;
      continue;
    }

    const payer = normalizeWallet(tx.from);
    if (!payer || isExcludedWallet(payer, input.excludedWallets) || payer === payTo) {
      skipped.excluded_wallet += 1;
      continue;
    }

    if (tx.blockTime < input.periodStart || tx.blockTime > input.periodEnd) {
      skipped.outside_period += 1;
      continue;
    }
    if (tx.blockTime < effectiveFloor) {
      skipped.before_start_or_test += 1;
      continue;
    }
    if (input.endDate && tx.blockTime > input.endDate) {
      skipped.after_end += 1;
      continue;
    }

    if (entry.amountAtomic && entry.amountAtomic.trim() !== tx.amountAtomic.toString()) {
      skipped.wrong_amount += 1;
      continue;
    }

    seenMarkers.add(markerKey);
    seenTx.add(txKey);

    grossAtomic += tx.amountAtomic;
    lines.push({
      txHash: txKey,
      logIndex: tx.logIndex,
      blockTime: tx.blockTime.toISOString(),
      payer,
      amountUsd: atomicToUsd(tx.amountAtomic),
      amountAtomic: tx.amountAtomic.toString(),
      firstReferralDate: issued.issuedAt.toISOString(),
      firstChannel: `marker:${parsed.campaign}`,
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
    attributionMode: ATTRIBUTION_MODE_MARKER_LOG_MATCH,
    periodStart: input.periodStart.toISOString(),
    periodEnd: input.periodEnd.toISOString(),
    thresholdUsd: input.thresholdUsd,
    lines,
    attributedCallCount: lines.length,
    grossUsd,
    shareUsd,
    rolloverInUsd: input.rolloverInUsd,
    payoutUsd: payout.payoutUsd,
    rolloverOutUsd: payout.rolloverOutUsd,
    meetsThreshold: payout.meetsThreshold,
    candidateTransferCount: input.transfers.length,
    skipped,
  };
}
