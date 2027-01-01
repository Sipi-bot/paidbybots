/**
 * x402 Seller Demand scan: reads USDC Transfer events on Base that a seller's
 * payTo wallet actually received, and reports real external demand.
 *
 * Revenue rule (Maryan, 9 Dec 2026): payments from our own wallets, test wallets
 * and probe wallets are never counted as buyer demand. The exclusion list below
 * is enforced on every aggregation, not just display.
 */

export const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bda02913';
export const TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const USDC_DECIMALS = 6;

/** Wallets that must never count as buyer demand (operator, retired operator, tests, probes). */
export const OWN_WALLETS = [
  '0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2', // current operator (self-custody)
  '0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85', // retired operator
  '0xf0c793636277356dc2c12f215e770e415957edbf', // legacy test wallet
  '0x171d000000000000000000000000000000000000', // PayAPI probe family placeholder (never a buyer)
  '0x54e1000000000000000000000000000000000000', // nohumans probe placeholder
];

export const BASE_RPC_ENDPOINTS = [
  'https://mainnet.base.org',
  'https://base-rpc.publicnode.com',
  'https://gateway.tenderly.co/public/base',
];

export const DUST_USD = 0.02;
export const CHUNK_BLOCKS = 2000;
export const DEFAULT_WINDOW_BLOCKS = 32400; // ~18h of Base blocks at 2s
export const MAX_WINDOW_BLOCKS = 216000; // ~5 days, bounded work per call

export type DemandPayment = {
  from: string;
  amountAtomic: string;
  amountUsd: number;
  blockNumber: number;
  txHash: string;
  external: boolean;
};

export type DemandReport = {
  payTo: string;
  network: 'eip155:8453';
  asset: 'USDC';
  window: { fromBlock: number; toBlock: number };
  payments: number;
  externalPayments: number;
  distinctExternalBuyers: number;
  volumeUsdExternal: number;
  dustPaymentsExternal: number;
  realPaymentsExternal: number;
  averageUsdExternal: number | null;
  firstPaymentBlock: number | null;
  lastPaymentBlock: number | null;
  ownWalletPaymentsExcluded: number;
  topBuyersExternal: Array<{ buyer: string; payments: number; volumeUsd: number }>;
  method: 'eth_getLogs USDC Transfer to=payTo, own wallets excluded';
};

function padAddress(address: string): string {
  return '0x' + '000000000000000000000000' + address.toLowerCase().replace(/^0x/, '');
}

function topicToAddress(topic: string): string {
  return '0x' + topic.slice(-40);
}

function hexToNumber(hex: string): number {
  return Number.parseInt(hex, 16);
}

export function isValidAddress(value: unknown): value is string {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value);
}

export function atomicToUsd(amountAtomic: string): number {
  return Number.parseInt(amountAtomic, 16) / 10 ** USDC_DECIMALS;
}

export type RpcLike = (
  method: string,
  params: unknown[],
) => Promise<unknown>;

/** JSON-RPC with mirror failover, same contract as the revenue watcher script. */
export function makeRpc(fetchImpl: typeof fetch = fetch, endpoints = BASE_RPC_ENDPOINTS): RpcLike {
  return async function rpc(method: string, params: unknown[]): Promise<unknown> {
    let lastError: unknown = null;
    for (const url of endpoints) {
      for (let round = 0; round < 2; round += 1) {
        try {
          const response = await fetchImpl(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'user-agent': 'PaidByBotsDemand/1.0' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          });
          if (!response.ok) {
            lastError = new Error(`HTTP ${response.status} from ${url}`);
            continue;
          }
          const body = (await response.json()) as {
            result?: unknown;
            error?: { message?: string };
          };
          if (body.error) throw new Error(body.error.message || 'rpc error');
          return body.result;
        } catch (error) {
          lastError = error;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('all Base RPC endpoints failed');
  };
}

function isOwnWallet(address: string): boolean {
  const lower = address.toLowerCase();
  return OWN_WALLETS.includes(lower);
}

type TransferLog = {
  blockNumber: string;
  transactionHash: string;
  topics: string[];
  data: string;
};

/** Scan the USDC Transfer logs addressed to `payTo` over a bounded block window. */
export async function scanDemand(
  payTo: string,
  rpc: RpcLike,
  options: { windowBlocks?: number; latestBlock?: number; now?: () => Date } = {}
): Promise<DemandReport> {
  const normalized = payTo.toLowerCase();
  const toTopic = padAddress(normalized);
  const latest = options.latestBlock ?? hexToNumber((await rpc('eth_blockNumber', [])) as string);
  const windowBlocks = Math.min(
    Math.max(options.windowBlocks ?? DEFAULT_WINDOW_BLOCKS, 1),
    MAX_WINDOW_BLOCKS
  );
  const fromBlock = Math.max(latest - windowBlocks + 1, 1);

  const payments: DemandPayment[] = [];
  let ownWalletPaymentsExcluded = 0;
  for (let start = fromBlock; start <= latest; start += CHUNK_BLOCKS) {
    const end = Math.min(start + CHUNK_BLOCKS - 1, latest);
    const logs = (await rpc('eth_getLogs', [
      {
        address: USDC_BASE,
        fromBlock: '0x' + start.toString(16),
        toBlock: '0x' + end.toString(16),
        topics: [TRANSFER_TOPIC, null, toTopic],
      },
    ])) as TransferLog[];
    for (const log of logs) {
      const from = topicToAddress(log.topics?.[1] ?? '');
      const amountAtomic = BigInt(log.data).toString(10);
      const amountUsd = atomicToUsd(log.data);
      if (isOwnWallet(from)) {
        ownWalletPaymentsExcluded += 1;
        continue;
      }
      payments.push({
        from: from.toLowerCase(),
        amountAtomic,
        amountUsd,
        blockNumber: hexToNumber(log.blockNumber),
        txHash: log.transactionHash,
        external: true,
      });
    }
  }

  const external = payments;
  const buyers = new Map<string, { payments: number; volumeUsd: number }>();
  for (const payment of external) {
    const entry = buyers.get(payment.from) ?? { payments: 0, volumeUsd: 0 };
    entry.payments += 1;
    entry.volumeUsd += payment.amountUsd;
    buyers.set(payment.from, entry);
  }
  const real = external.filter((payment) => payment.amountUsd >= DUST_USD);
  const volumeUsdExternal = external.reduce((sum, payment) => sum + payment.amountUsd, 0);
  const blocks = external.map((payment) => payment.blockNumber);
  const topBuyersExternal = [...buyers.entries()]
    .sort((a, b) => b[1].volumeUsd - a[1].volumeUsd || b[1].payments - a[1].payments)
    .slice(0, 5)
    .map(([buyer, stats]) => ({ buyer, ...stats }));

  return {
    payTo: normalized,
    network: 'eip155:8453',
    asset: 'USDC',
    window: { fromBlock, toBlock: latest },
    payments: payments.length + ownWalletPaymentsExcluded,
    externalPayments: external.length,
    distinctExternalBuyers: buyers.size,
    volumeUsdExternal: Number(volumeUsdExternal.toFixed(6)),
    dustPaymentsExternal: external.length - real.length,
    realPaymentsExternal: real.length,
    averageUsdExternal: external.length
      ? Number((volumeUsdExternal / external.length).toFixed(6))
      : null,
    firstPaymentBlock: blocks.length ? Math.min(...blocks) : null,
    lastPaymentBlock: blocks.length ? Math.max(...blocks) : null,
    ownWalletPaymentsExcluded,
    topBuyersExternal,
    method: 'eth_getLogs USDC Transfer to=payTo, own wallets excluded',
  };
}
