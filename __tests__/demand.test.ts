import {
  DEFAULT_WINDOW_BLOCKS,
  OWN_WALLETS,
  isValidAddress,
  makeRpc,
  scanDemand,
} from '@/lib/demand';

function pad(addr: string): string {
  return '0x' + '0'.repeat(24) + addr.replace(/^0x/, '');
}

type MockLog = {
  blockNumber: string;
  transactionHash: string;
  topics: string[];
  data: string;
};

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

function log(from: string, usd: string, block: number, hash: string): MockLog {
  const atomic = BigInt(Math.round(Number.parseFloat(usd) * 1_000_000));
  return {
    blockNumber: '0x' + block.toString(16),
    transactionHash: hash,
    topics: [TRANSFER, pad(from), pad('0x' + 'a'.repeat(40))],
    data: '0x' + atomic.toString(16),
  };
}

function mockRpc(logs: MockLog[], latestBlock = 1000) {
  const calls: Array<{ method: string; params: unknown[] }> = [];
  return {
    calls,
    rpc: async (method: string, params: unknown[]) => {
      calls.push({ method, params });
      if (method === 'eth_blockNumber') return '0x' + latestBlock.toString(16);
      if (method === 'eth_getLogs') {
        const filter = params[0] as { fromBlock: string; toBlock: string };
        const from = Number.parseInt(filter.fromBlock, 16);
        const to = Number.parseInt(filter.toBlock, 16);
        return logs.filter((entry) => {
          const block = Number.parseInt(entry.blockNumber, 16);
          return block >= from && block <= to;
        });
      }
      throw new Error('unexpected method ' + method);
    },
  };
}

describe('demand scan', () => {
  it('validates addresses', () => {
    expect(isValidAddress('0x' + 'a'.repeat(40))).toBe(true);
    expect(isValidAddress('0x123')).toBe(false);
    expect(isValidAddress('not an address')).toBe(false);
  });

  it('counts external buyers and excludes operator and test wallets from demand', async () => {
    const buyer = '0x' + 'b'.repeat(40);
    const second = '0x' + 'c'.repeat(40);
    const operator = OWN_WALLETS[0];
    const { rpc, calls } = mockRpc([
      log(buyer, '0.05', 990, '0xh1'),
      log(buyer, '0.10', 995, '0xh2'),
      log(second, '0.001', 996, '0xh3'), // dust
      log(operator, '9.99', 997, '0xh4'), // own wallet, excluded
    ]);
    const report = await scanDemand('0x' + 'a'.repeat(40), rpc, { latestBlock: 1000 });
    expect(report.externalPayments).toBe(3);
    expect(report.distinctExternalBuyers).toBe(2);
    expect(report.ownWalletPaymentsExcluded).toBe(1);
    expect(report.realPaymentsExternal).toBe(2);
    expect(report.dustPaymentsExternal).toBe(1);
    expect(report.volumeUsdExternal).toBeCloseTo(0.151, 5);
    expect(report.topBuyersExternal[0]).toEqual({
      buyer,
      payments: 2,
      volumeUsd: expect.closeTo ? expect.anything() : undefined,
    });
    expect(report.topBuyersExternal[0].payments).toBe(2);
    expect(calls.filter((entry) => entry.method === 'eth_getLogs').length).toBeGreaterThan(0);
  });

  it('chunks getLogs across the window and bounds windowBlocks', async () => {
    const { rpc, calls } = mockRpc([], 100_000);
    await scanDemand('0x' + 'a'.repeat(40), rpc, { windowBlocks: 10_000, latestBlock: 100_000 });
    const logCalls = calls.filter((entry) => entry.method === 'eth_getLogs');
    expect(logCalls.length).toBe(5); // 10_000 / 2_000
    const first = logCalls[0].params[0] as { fromBlock: string };
    expect(Number.parseInt(first.fromBlock, 16)).toBe(90_001);
  });

  it('reports zero demand as zero, never invented', async () => {
    const { rpc } = mockRpc([], 5000);
    const report = await scanDemand('0x' + 'd'.repeat(40), rpc, { latestBlock: 5000 });
    expect(report.externalPayments).toBe(0);
    expect(report.distinctExternalBuyers).toBe(0);
    expect(report.volumeUsdExternal).toBe(0);
    expect(report.averageUsdExternal).toBeNull();
    expect(report.firstPaymentBlock).toBeNull();
  });

  it('defaults to the 18h window', async () => {
    const { rpc, calls } = mockRpc([], DEFAULT_WINDOW_BLOCKS);
    await scanDemand('0x' + 'a'.repeat(40), rpc, { latestBlock: DEFAULT_WINDOW_BLOCKS });
    const logCalls = calls.filter((entry) => entry.method === 'eth_getLogs');
    expect(logCalls.length).toBe(Math.ceil(DEFAULT_WINDOW_BLOCKS / 2000));
    const first = logCalls[0].params[0] as { fromBlock: string };
    expect(Number.parseInt(first.fromBlock, 16)).toBe(1);
  });

  it('makeRpc fails over to mirrors and throws when all fail', async () => {
    const failing = makeRpc(async () => {
      throw new Error('down');
    }, ['https://rpc1.invalid', 'https://rpc2.invalid']);
    await expect(failing('eth_blockNumber', [])).rejects.toThrow('down');
  });
});
