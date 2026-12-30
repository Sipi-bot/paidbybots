import type { PrismaClient } from '@prisma/client';
import routes from '@/data/first-party-routes.json';
import { FAST_TRACK_PAY_TO } from '@/lib/fast-track';
import { exclusionReasonFor } from '@/lib/revshare/exclusions';
import { migrateFirstPartyPayTo } from '@/scripts/seed-first-party';

const OLD = '0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85';
const NEW = '0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2';

describe('first-party payment recipient', () => {
  it('uses the self-custody wallet for first-party listings and fast-track', () => {
    expect(FAST_TRACK_PAY_TO.toLowerCase()).toBe(NEW);
    expect(routes.length).toBeGreaterThan(0);
    for (const row of routes) {
      expect(row.operatorType).toBe('first_party');
      expect(row.payTo.toLowerCase()).toBe(NEW);
    }
  });

  it('keeps both current and previous operator wallets excluded', () => {
    const input = { payTo: '0x1111111111111111111111111111111111111111', disputed: new Set<string>() };
    expect(exclusionReasonFor(OLD, input)).toBe('operator');
    expect(exclusionReasonFor(NEW, input)).toBe('operator');
  });

  it('migrates only first-party Base listings on operator hosts', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 439 });
    const db = { listing: { updateMany } } as unknown as Pick<PrismaClient, 'listing'>;
    await expect(migrateFirstPartyPayTo(db)).resolves.toBe(439);
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        operatorType: 'first_party',
        network: 'eip155:8453',
        payTo: { equals: OLD, mode: 'insensitive' },
        OR: [
          { endpointUrl: { startsWith: 'https://sipiteno.com/' } },
          { endpointUrl: { startsWith: 'https://sipi.bot/' } },
          { endpointUrl: { startsWith: 'https://sanctionsai.dev/' } },
        ],
      },
      data: { payTo: NEW },
    });
  });
});
