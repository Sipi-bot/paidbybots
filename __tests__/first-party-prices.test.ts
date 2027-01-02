import path from 'path';
import type { PrismaClient } from '@prisma/client';
import routes from '@/data/first-party-routes.json';
import snapshot from './fixtures/first-party-live-prices.json';
import { seedFirstPartyFromFile } from '@/scripts/seed-first-party';
import { toFirstPartyRow } from '@/lib/importers/map';

const PAY_TO = '0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2';
const CAN_I_PAY = 'https://sipiteno.com/api/x402/x402-can-i-pay';
const SELLER_SAFETY = 'https://sipiteno.com/api/x402/x402-seller-safety';

describe('first-party seed prices', () => {
  it.each([CAN_I_PAY, SELLER_SAFETY])('%s is seeded at $0.05 USDC on Base', (url) => {
    const matches = routes.filter((row) => row.endpointUrl === url);
    expect(matches).toHaveLength(1);
    const row = toFirstPartyRow(matches[0]);
    expect(row).toMatchObject({
      priceUsd: '0.05',
      priceAtomic: '50000',
      asset: 'USDC',
      network: 'eip155:8453',
      payTo: PAY_TO,
    });
    expect(row.description?.match(/\$[0-9]+(?:\.[0-9]+)?/g)).toEqual(['$0.05']);
  });

  it('matches the recorded live price snapshot for every first-party route', () => {
    const live = new Map(snapshot.listings.map((row) => [row.endpointUrl, row]));
    expect(new Set(routes.map((row) => row.endpointUrl)).size).toBe(routes.length);
    expect(routes.map((row) => row.endpointUrl).sort()).toEqual([...live.keys()].sort());

    const mismatches: unknown[] = [];
    for (const row of routes) {
      const expected = live.get(row.endpointUrl)!;
      const actual = {
        amount: Math.round(Number(row.priceUsd) * 1e6),
        priceAtomic: row.priceAtomic,
        network: row.network,
        payTo: row.payTo.toLowerCase(),
      };
      const want = {
        amount: Math.round(Number(expected.priceUsd) * 1e6),
        priceAtomic: expected.priceAtomic,
        network: expected.network,
        payTo: PAY_TO,
      };
      if (JSON.stringify(actual) !== JSON.stringify(want) || expected.payTo !== PAY_TO) {
        mismatches.push({ endpointUrl: row.endpointUrl, actual, want });
      }
    }
    expect(mismatches).toEqual([]);
  });

  const recorded: { endpointUrl: string; description?: string }[] = snapshot.listings;

  it.each([
    'https://sipiteno.com/api/x402-store-check',
    'https://sipiteno.com/api/x402/email-send',
  ])('%s keeps the recorded live description', (url) => {
    const expected = recorded.find((row) => row.endpointUrl === url)?.description;
    const row = routes.find((item) => item.endpointUrl === url)!;
    expect(typeof expected).toBe('string');
    expect(expected?.length).toBeGreaterThan(0);
    expect(row.description).toBe(expected);
    expect(toFirstPartyRow(row).description).toBe(expected);
  });

  it('matches every recorded live sipiteno description', () => {
    const expected = new Map(recorded.map((row) => [row.endpointUrl, row.description]));
    const sipiteno = routes.filter((row) => new URL(row.endpointUrl).hostname === 'sipiteno.com');
    expect(sipiteno.length).toBeGreaterThan(0);
    const changed = sipiteno
      .filter((row) => typeof expected.get(row.endpointUrl) !== 'string' || row.description !== expected.get(row.endpointUrl))
      .map((row) => row.endpointUrl);
    expect(changed).toEqual([]);
  });

  it('overwrites stale catalogue rows with the current prices when the seed runs', async () => {
    const stale: Record<string, Record<string, unknown>> = {
      [CAN_I_PAY]: { id: 'can-i-pay', endpointUrl: CAN_I_PAY, priceUsd: '0.003', priceAtomic: '3000', operatorType: 'first_party', payTo: PAY_TO },
      [SELLER_SAFETY]: { id: 'seller-safety', endpointUrl: SELLER_SAFETY, priceUsd: '0.002', priceAtomic: '2000', operatorType: 'first_party', payTo: PAY_TO },
    };
    const create = jest.fn().mockResolvedValue({});
    const update = jest.fn().mockResolvedValue({});
    const listing = {
      findUnique: jest.fn(async ({ where }: { where: { endpointUrl: string } }) => stale[where.endpointUrl] ?? null),
      findMany: jest.fn().mockResolvedValue([]),
      create,
      update,
    };
    const file = path.join(process.cwd(), 'data', 'first-party-routes.json');
    const report = await seedFirstPartyFromFile(file, { listing } as unknown as PrismaClient);

    expect(report).toMatchObject({ total: routes.length, updated: 2, created: routes.length - 2, skipped: 0 });
    for (const id of ['can-i-pay', 'seller-safety']) {
      expect(update).toHaveBeenCalledWith({
        where: { id },
        data: expect.objectContaining({ priceUsd: '0.05', priceAtomic: '50000', payTo: PAY_TO }),
      });
    }
    for (const [args] of [...create.mock.calls, ...update.mock.calls]) {
      expect(String(args.data.payTo).toLowerCase()).toBe(PAY_TO);
    }
    expect(JSON.stringify([create.mock.calls, update.mock.calls]).toLowerCase()).not.toContain('0x' + 'e30f');
  });
});
