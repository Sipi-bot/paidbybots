import { createPublicClient, http, parseAbiItem, type Hex } from 'viem';
import { base } from 'viem/chains';
import {
  BASE_USDC_ADDRESS,
  DEFAULT_BASE_RPC_URL,
  FALLBACK_BASE_RPC_URLS,
} from '@/lib/revshare/constants';
import type { ChainTransfer } from '@/lib/revshare/statement';
import { normalizeWallet } from '@/lib/revshare/wallets';

const TRANSFER_EVENT = parseAbiItem(
  'event Transfer(address indexed from, address indexed to, uint256 value)'
);

const LOG_CHUNK = BigInt(2000);
const MAX_ATTEMPTS = 4;

export function baseRpcUrls(): string[] {
  const configured = process.env.BASE_RPC_URL?.trim();
  const urls = configured ? [configured, ...FALLBACK_BASE_RPC_URLS] : [DEFAULT_BASE_RPC_URL, ...FALLBACK_BASE_RPC_URLS];
  return [...new Set(urls)];
}

export function baseRpcUrl(): string {
  return baseRpcUrls()[0] ?? DEFAULT_BASE_RPC_URL;
}

function clientFor(url: string) {
  return createPublicClient({
    chain: base,
    transport: http(url, { timeout: 20_000 }),
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRpc<T>(fn: (rpc: ReturnType<typeof clientFor>) => Promise<T>): Promise<T> {
  const urls = baseRpcUrls();
  let lastError: unknown;
  for (const url of urls) {
    const rpc = clientFor(url);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        return await fn(rpc);
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        const retryable = /429|403|limit|timeout|503|502/i.test(message);
        if (!retryable || attempt === MAX_ATTEMPTS) break;
        await sleep(400 * attempt);
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Base RPC request failed');
}

async function blockTimestamp(blockNumber: bigint): Promise<bigint> {
  const block = await withRpc((rpc) => rpc.getBlock({ blockNumber }));
  return block.timestamp;
}

async function estimateBlock(target: Date, latest: bigint): Promise<bigint> {
  const latestTs = await blockTimestamp(latest);
  const targetSec = BigInt(Math.floor(target.getTime() / 1000));
  if (targetSec >= latestTs) return latest;
  const delta = latestTs - targetSec;
  const estimate = latest > delta / BigInt(2) ? latest - delta / BigInt(2) : BigInt(1);
  return estimate < BigInt(1) ? BigInt(1) : estimate;
}

async function blockAtOrAfter(target: Date, latest: bigint): Promise<bigint> {
  const targetSec = BigInt(Math.floor(target.getTime() / 1000));
  const guess = await estimateBlock(target, latest);
  let low = guess > BigInt(2000) ? guess - BigInt(2000) : BigInt(1);
  let high = guess + BigInt(2000) > latest ? latest : guess + BigInt(2000);
  if ((await blockTimestamp(low)) > targetSec) low = BigInt(1);
  if ((await blockTimestamp(high)) < targetSec) high = latest;
  while (low < high) {
    const mid = (low + high) / BigInt(2);
    if ((await blockTimestamp(mid)) < targetSec) low = mid + BigInt(1);
    else high = mid;
  }
  return low;
}

async function blockAtOrBefore(target: Date, latest: bigint): Promise<bigint> {
  const targetSec = BigInt(Math.floor(target.getTime() / 1000));
  const guess = await estimateBlock(target, latest);
  let low = guess > BigInt(2000) ? guess - BigInt(2000) : BigInt(1);
  let high = guess + BigInt(2000) > latest ? latest : guess + BigInt(2000);
  if ((await blockTimestamp(low)) > targetSec) low = BigInt(1);
  if ((await blockTimestamp(high)) < targetSec) high = latest;
  while (low < high) {
    const mid = (low + high + BigInt(1)) / BigInt(2);
    if ((await blockTimestamp(mid)) > targetSec) high = mid - BigInt(1);
    else low = mid;
  }
  return low;
}

export async function fetchUsdcTransfersToPayTo(input: {
  payTo: string;
  from: Date;
  to: Date;
}): Promise<ChainTransfer[]> {
  const payTo = normalizeWallet(input.payTo);
  if (!payTo) throw new Error('payTo must be an EVM address');

  const latest = await withRpc((rpc) => rpc.getBlockNumber());
  const fromBlock = await blockAtOrAfter(input.from, latest);
  const toBlock = await blockAtOrBefore(input.to, latest);
  if (fromBlock > toBlock) return [];

  const transfers: ChainTransfer[] = [];
  const blockTimes = new Map<string, Date>();

  for (let start = fromBlock; start <= toBlock; start += LOG_CHUNK) {
    const end = start + LOG_CHUNK - BigInt(1) > toBlock ? toBlock : start + LOG_CHUNK - BigInt(1);
    const logs = await withRpc((rpc) =>
      rpc.getLogs({
        address: BASE_USDC_ADDRESS as Hex,
        event: TRANSFER_EVENT,
        args: { to: payTo as Hex },
        fromBlock: start,
        toBlock: end,
      })
    );

    for (const log of logs) {
      const from = normalizeWallet(log.args.from ?? '');
      const to = normalizeWallet(log.args.to ?? '');
      if (!from || !to || log.blockNumber === null || !log.transactionHash) continue;
      const blockKey = log.blockNumber.toString();
      let blockTime = blockTimes.get(blockKey);
      if (!blockTime) {
        const blockNumber = log.blockNumber;
        const block = await withRpc((rpc) => rpc.getBlock({ blockNumber }));
        blockTime = new Date(Number(block.timestamp) * 1000);
        blockTimes.set(blockKey, blockTime);
      }
      transfers.push({
        txHash: log.transactionHash.toLowerCase(),
        logIndex: log.logIndex ?? 0,
        blockNumber: Number(log.blockNumber),
        blockTime,
        from,
        to,
        amountAtomic: log.args.value ?? BigInt(0),
      });
    }
  }

  return transfers;
}
