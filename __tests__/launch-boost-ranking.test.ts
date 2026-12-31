import type { Listing } from '@prisma/client';
import { prisma } from '@/lib/db';
import {
  categoryDirectoryPage,
  isActiveLaunchBoost,
  LAUNCH_BOOST_DURATION_MS,
  selectLaunchBoostSlots,
  showsSponsoredLabel,
} from '@/lib/launch-boost-ranking';
import { directoryOrderBy } from '@/lib/ranking';
import { catalogOrderBy } from '@/lib/catalog';

jest.mock('@/lib/db', () => ({
  prisma: { listing: { findMany: jest.fn(), count: jest.fn() } },
}));

const now = new Date('2026-12-31T15:00:00.000Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

function row(id: string, extra: Partial<Listing> = {}): Listing {
  return {
    id,
    endpointUrl: `https://${id}.example.com`,
    name: id,
    description: 'shared',
    category: 'Finance',
    operatorType: 'third_party',
    verified402: true,
    sponsored: false,
    launchBoostPaidAt: null,
    checkStatus: 'valid',
    ...extra,
  } as Listing;
}

type Condition = Record<string, unknown>;

function matches(item: Listing, condition: unknown): boolean {
  if (!condition) return true;
  const c = condition as Condition;
  return Object.entries(c).every(([key, value]) => {
    if (key === 'AND') return (value as unknown[]).every((v) => matches(item, v));
    if (key === 'OR') return (value as unknown[]).some((v) => matches(item, v));
    const actual = (item as unknown as Record<string, unknown>)[key];
    if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
      const op = value as Record<string, unknown>;
      if ('notIn' in op && (op.notIn as unknown[]).includes(actual)) return false;
      if ('in' in op && !(op.in as unknown[]).includes(actual)) return false;
      if ('gt' in op) {
        if (!(actual instanceof Date) || actual.getTime() <= (op.gt as Date).getTime()) return false;
      }
      if ('lte' in op) {
        if (!(actual instanceof Date) || actual.getTime() > (op.lte as Date).getTime()) return false;
      }
      if ('contains' in op) {
        if (typeof actual !== 'string' || !actual.toLowerCase().includes(String(op.contains).toLowerCase())) return false;
      }
      return true;
    }
    return actual === value;
  });
}

let data: Listing[] = [];

function install(rows: Listing[]) {
  data = rows.slice();
  const normal = () =>
    data.slice().sort((a, b) => {
      if (a.operatorType !== b.operatorType) return a.operatorType < b.operatorType ? -1 : 1;
      return a.endpointUrl < b.endpointUrl ? -1 : a.endpointUrl > b.endpointUrl ? 1 : 0;
    });
  (prisma.listing.findMany as jest.Mock).mockImplementation(
    async (args: { where?: unknown; skip?: number; take?: number }) => {
      const found = normal().filter((l) => matches(l, args.where));
      const skip = args.skip ?? 0;
      return found.slice(skip, args.take === undefined ? undefined : skip + args.take);
    }
  );
  (prisma.listing.count as jest.Mock).mockImplementation(
    async (args: { where?: unknown }) => data.filter((l) => matches(l, args.where)).length
  );
}

async function view(page = 1, pageSize = 24, search = '', category = 'Finance', time = now) {
  return categoryDirectoryPage({ category, search, page, pageSize, now: time });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Launch Boost category ranking', () => {
  it('puts the two earliest paid active boosts first and leaves the rest in normal order', async () => {
    install([
      row('a-first', { operatorType: 'first_party' }),
      row('b-normal'),
      row('c-third-paid', { launchBoostPaidAt: daysAgo(1) }),
      row('d-second-paid', { launchBoostPaidAt: daysAgo(2) }),
      row('e-first-paid', { launchBoostPaidAt: daysAgo(3) }),
      row('f-other-category', { category: 'Weather', launchBoostPaidAt: daysAgo(5) }),
    ]);
    const before = JSON.stringify(data);
    const result = await view();
    expect(result.total).toBe(5);
    expect(result.listings.map((l) => l.id)).toEqual([
      'e-first-paid',
      'd-second-paid',
      'a-first',
      'b-normal',
      'c-third-paid',
    ]);
    expect(showsSponsoredLabel(result.listings[4], now)).toBe(true);
    expect((await view(1, 24, '', 'Weather')).listings.map((l) => l.id)).toEqual(['f-other-category']);
    expect(JSON.stringify(data)).toBe(before);
  });

  it('keeps category slot ownership when searching within the category', async () => {
    install([
      row('a-normal', { name: 'rate' }),
      row('b-first-paid', { name: 'rate', launchBoostPaidAt: daysAgo(3) }),
      row('c-second-paid', { name: 'other', launchBoostPaidAt: daysAgo(2) }),
      row('d-third-paid', { name: 'rate', launchBoostPaidAt: daysAgo(1) }),
      row('e-weather', { category: 'Weather', name: 'rate', launchBoostPaidAt: daysAgo(4) }),
      row('f-later-normal', { name: 'RATE info' }),
    ]);
    const result = await view(1, 24, 'rate');
    expect(result.listings.map((l) => l.id)).toEqual([
      'b-first-paid',
      'a-normal',
      'd-third-paid',
      'f-later-normal',
    ]);
    expect(result.total).toBe(4);
  });

  it('expires exactly 30 days after payment without a database write', async () => {
    const paid = daysAgo(30);
    const expired = row('z-expired', { launchBoostPaidAt: paid });
    expect(isActiveLaunchBoost(expired, new Date(now.getTime() - 1))).toBe(true);
    expect(isActiveLaunchBoost(expired, now)).toBe(false);
    expect(showsSponsoredLabel(expired, now)).toBe(false);
    expect(LAUNCH_BOOST_DURATION_MS).toBe(2592000000);

    install([
      row('a-normal'),
      expired,
      row('m-second', { launchBoostPaidAt: daysAgo(10) }),
      row('n-third', { launchBoostPaidAt: daysAgo(5) }),
    ]);
    expect((await view(1, 24, '', 'Finance', new Date(now.getTime() - 1))).listings.map((l) => l.id)).toEqual([
      'z-expired',
      'm-second',
      'a-normal',
      'n-third',
    ]);
    expect((await view()).listings.map((l) => l.id)).toEqual([
      'm-second',
      'n-third',
      'a-normal',
      'z-expired',
    ]);
  });

  it('never promotes first-party, unverified, future, or undated listings', async () => {
    const candidates = [
      row('a-first', { operatorType: 'first_party', sponsored: true, launchBoostPaidAt: daysAgo(10) }),
      row('b-unverified', { verified402: false, launchBoostPaidAt: daysAgo(9) }),
      row('c-future', { launchBoostPaidAt: new Date(now.getTime() + 1000) }),
      row('d-undated', { sponsored: true }),
      row('e-active', { launchBoostPaidAt: daysAgo(1) }),
    ];
    expect(selectLaunchBoostSlots(candidates, 'Finance', now).map((l) => l.id)).toEqual(['e-active']);
    expect(showsSponsoredLabel(candidates[0], now)).toBe(false);
    install(candidates);
    expect((await view()).listings.map((l) => l.id)).toEqual([
      'e-active',
      'a-first',
      'c-future',
      'd-undated',
    ]);
  });

  it('paginates without duplicating or losing listings', async () => {
    install([
      row('a'),
      row('b'),
      row('c', { launchBoostPaidAt: daysAgo(2) }),
      row('d', { launchBoostPaidAt: daysAgo(1) }),
      row('e'),
      row('f'),
      row('g'),
    ]);
    const pages = [];
    for (let p = 1; p <= 4; p++) pages.push(...(await view(p, 3)).listings.map((l) => l.id));
    expect(pages).toEqual(['c', 'd', 'a', 'b', 'e', 'f', 'g']);

    const single = [];
    for (let p = 1; p <= 7; p++) single.push(...(await view(p, 1)).listings.map((l) => l.id));
    expect(single).toEqual(pages);
  });

  it('breaks equal payment times consistently and keeps agent feed ordering', () => {
    const paid = daysAgo(1);
    const slots = selectLaunchBoostSlots(
      [row('c', { launchBoostPaidAt: paid }), row('a', { launchBoostPaidAt: paid }), row('b', { launchBoostPaidAt: paid })],
      'Finance',
      now
    );
    expect(slots.map((l) => l.id)).toEqual(['a', 'b']);
    expect(directoryOrderBy()).toEqual([{ operatorType: 'asc' }, { endpointUrl: 'asc' }]);
    expect(catalogOrderBy()).toEqual([{ operatorType: 'asc' }, { submittedAt: 'desc' }]);
  });
});
