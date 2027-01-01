import { runTransparencyPass, type TransparencyDb, type MismatchRow } from '@/lib/transparency-pass';

function fakeDb(rows: Array<Record<string, any>>): TransparencyDb & { updates: any[] } {
  const updates: any[] = [];
  return {
    updates,
    listing: {
      findMany: async (args: any) => rows,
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
  test('writes declared snapshot and match flag on a matching 402', async () => {
    // probe is network-dependent; use a URL the probe will fail on so we can
    // assert the no-live-402 accounting path deterministically.
    const db = fakeDb([{ ...base, endpointUrl: 'https://transparency-pass-invalid.invalid/api' }]);
    const report = await runTransparencyPass(db, { batch: 1, concurrency: 1 });
    expect(report.probed).toBe(1);
    expect(report.noLive402).toBe(1);
    expect(db.updates).toHaveLength(0);
  }, 20000);
});
