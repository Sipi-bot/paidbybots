import { runTransparencyPass, type TransparencyDb } from '@/lib/transparency-pass';

jest.mock('@/lib/x402-probe', () => ({
  // Deterministic offline probe stub: no network in unit tests.
  probeX402Endpoint: jest.fn(async () => ({ success: false, status: 'error', message: 'dns failure' })),
  isTestnetNetwork: jest.fn(() => false),
}));

function fakeDb(rows: Array<Record<string, any>>): TransparencyDb & { updates: any[] } {
  const updates: any[] = [];
  return {
    updates,
    listing: {
      findMany: async () => rows,
      update: async (args: any) => {
        updates.push(args);
        return {};
      },
    },
  };
}

const base = {
  id: 'a',
  endpointUrl: 'https://example.com/api/x',
  priceUsd: '0.01',
  asset: 'USDC',
  network: 'eip155:8453',
  payTo: '0xabc',
  declaredPriceUsd: null,
  declaredAsset: null,
  declaredNetwork: null,
  declaredPayTo: null,
  listingKind: 'x402',
  sellerContact: null,
  sellerWebsite: null,
};

describe('transparency pass', () => {
  test('failed probe: no db write, counted as no live 402', async () => {
    const db = fakeDb([base]);
    const report = await runTransparencyPass(db, { batch: 1, concurrency: 1 });
    expect(report.probed).toBe(1);
    expect(report.noLive402).toBe(1);
    expect(report.match).toBe(0);
    expect(report.mismatch).toBe(0);
    expect(db.updates).toHaveLength(0);
  });

  test('mainnet 402 that differs from declared terms writes the mismatch and reports the row', async () => {
    const { probeX402Endpoint, isTestnetNetwork } = jest.requireMock('@/lib/x402-probe') as {
      probeX402Endpoint: jest.Mock;
      isTestnetNetwork: jest.Mock;
    };
    probeX402Endpoint.mockImplementationOnce(async () => ({
      success: true,
      status: 'valid',
      message: 'ok',
      x402Version: 'v2',
      paymentRequirements: {
        price: '0.05',
        priceAtomic: '50000',
        asset: 'USDC',
        network: 'eip155:84532',
        payTo: '0xbbb',
      },
    }));
    isTestnetNetwork.mockReturnValueOnce(true); // live terms testnet: row must stay untouched
    const db = fakeDb([base]);
    const report = await runTransparencyPass(db, { batch: 1, concurrency: 1 });
    expect(report.noLive402).toBe(1);
    expect(db.updates).toHaveLength(0);

    isTestnetNetwork.mockReturnValueOnce(false); // mainnet mismatch path
    probeX402Endpoint.mockImplementationOnce(async () => ({
      success: true,
      status: 'valid',
      message: 'ok',
      x402Version: 'v2',
      paymentRequirements: {
        price: '0.05',
        priceAtomic: '50000',
        asset: 'USDC',
        network: 'eip155:8453',
        payTo: '0xabc',
      },
    }));
    const db2 = fakeDb([base]);
    const report2 = await runTransparencyPass(db2, { batch: 1, concurrency: 1 });
    expect(report2.mismatch).toBe(1);
    expect(report2.mismatches[0]).toMatchObject({
      url: 'https://example.com/api/x',
      fields: 'amount',
      declaredPriceUsd: '0.01',
      livePriceUsd: '0.05',
      payToChanged: false,
    });
    expect(db2.updates[0].data).toMatchObject({
      declaredPriceUsd: '0.01',
      priceMatchesListing: false,
      priceMismatchFields: 'amount',
    });
  });

  test('mainnet 402 that matches writes priceMatchesListing true', async () => {
    const { probeX402Endpoint, isTestnetNetwork } = jest.requireMock('@/lib/x402-probe') as {
      probeX402Endpoint: jest.Mock;
      isTestnetNetwork: jest.Mock;
    };
    probeX402Endpoint.mockImplementationOnce(async () => ({
      success: true,
      status: 'valid',
      message: 'ok',
      x402Version: 'v2',
      paymentRequirements: {
        price: '0.01',
        priceAtomic: '10000',
        asset: 'USDC',
        network: 'eip155:8453',
        payTo: '0xABC',
      },
    }));
    isTestnetNetwork.mockReturnValueOnce(false);
    const db = fakeDb([base]);
    const report = await runTransparencyPass(db, { batch: 1, concurrency: 1 });
    expect(report.match).toBe(1);
    expect(db.updates[0].data).toMatchObject({
      priceMatchesListing: true,
      priceMismatchFields: null,
      declaredPayTo: '0xabc',
    });
  });
});
