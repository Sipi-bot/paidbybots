import { prisma } from '@/lib/db';
import { GET } from '@/app/api/distribution-blast/checkout/route';
import { categoryDirectoryPage } from '@/lib/launch-boost-ranking';

jest.mock('@/lib/db', () => ({
  prisma: { listing: { findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn() } },
}));

const db = prisma.listing as unknown as {
  findUnique: jest.Mock; findMany: jest.Mock; count: jest.Mock;
};
const key = 'NEXT_PUBLIC_STRIPE_LINK_DISTRIBUTION_BLAST';
const saved = { link: process.env[key], sponsors: process.env.CATEGORY_SPONSORS_JSON };
const day = 86400000;
const iso = (offset: number) => new Date(Date.now() + offset * day).toISOString();

function listing(id: string, extra: Record<string, unknown> = {}) {
  return {
    id, endpointUrl: 'https://' + id + '.example.com', category: 'Finance',
    operatorType: 'third_party', verified402: true, listingKind: 'x402',
    sponsored: false, launchBoostPaidAt: null, ...extra,
  };
}

let target: ReturnType<typeof listing>;

function setup(occupied: ReturnType<typeof listing>[] = []) {
  db.findMany.mockImplementation(async () => occupied);
}
function sponsor(id: string, category = 'Finance', end = 10) {
  return { id, category, startsAt: iso(-1), endsAt: iso(end) };
}
function call(value = 'https://paidbybots.com/listing/buyer') {
  return GET(new Request('https://paidbybots.com/api/distribution-blast/checkout?listing=' + encodeURIComponent(value)));
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env[key] = 'https://buy.stripe.com/test_example123';
  delete process.env.CATEGORY_SPONSORS_JSON;
  target = listing('buyer');
  db.findUnique.mockImplementation(async () => target);
  setup();
  db.count.mockResolvedValue(0);
});
afterAll(() => {
  for (const [k, v] of [[key, saved.link], ['CATEGORY_SPONSORS_JSON', saved.sponsors]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('Distribution Blast capacity-gated checkout', () => {
  it('redirects an eligible listing with one free slot to the configured Stripe link', async () => {
    setup([listing('a', { launchBoostPaidAt: new Date(Date.now() - day) })]);
    const res = await call();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('https://buy.stripe.com/test_example123?client_reference_id=buyer');
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('blocks checkout when two Launch Boosts occupy the category', async () => {
    setup(['a', 'b'].map((id) => listing(id, { launchBoostPaidAt: new Date(Date.now() - day) })));
    const res = await call();
    expect(res.status).toBe(409);
    expect(res.headers.get('location')).toBeNull();
    expect(await res.text()).toContain('waiting list');
  });

  it('counts Category Sponsorship and Launch Boost together', async () => {
    setup([listing('a', { launchBoostPaidAt: new Date(Date.now() - day) })]);
    process.env.CATEGORY_SPONSORS_JSON = JSON.stringify([sponsor('s')]);
    expect((await call()).status).toBe(409);
  });

  it('ignores expired placements and sponsors in other categories', async () => {
    setup(['a', 'b'].map((id) => listing(id, { launchBoostPaidAt: new Date(Date.now() - 31 * day) })));
    process.env.CATEGORY_SPONSORS_JSON = JSON.stringify([
      { id: 'old', category: 'Finance', startsAt: iso(-10), endsAt: iso(-1) },
      sponsor('other1', 'Weather'), sponsor('other2', 'Weather'),
    ]);
    expect((await call()).status).toBe(303);
  });

  it('rejects ineligible listings, overlapping boosts and invalid input', async () => {
    target = listing('buyer', { operatorType: 'first_party' });
    expect((await call()).status).toBe(422);
    target = listing('buyer', { launchBoostPaidAt: new Date(Date.now() - day) });
    expect((await call()).status).toBe(409);
    const res = await call('<script>alert(1)</script>');
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain('<script>');
  });

  it('fails closed on database or category configuration errors', async () => {
    process.env.CATEGORY_SPONSORS_JSON = '{invalid';
    expect((await call()).status).toBe(503);
    delete process.env.CATEGORY_SPONSORS_JSON;
    db.findUnique.mockRejectedValueOnce(new Error('offline'));
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get('location')).toBeNull();
  });

  it('stays disabled without a payment link', async () => {
    delete process.env[key];
    expect((await call()).status).toBe(503);
    expect(db.findUnique).not.toHaveBeenCalled();
  });

  it('limits priority ranking by active Category Sponsors', async () => {
    const rows = ['a', 'b'].map((id, i) => listing(id, { launchBoostPaidAt: new Date(Date.now() - (i + 1) * day) }));
    db.findMany.mockImplementation(async (args: { where?: { AND?: { launchBoostPaidAt?: unknown }[] } }) =>
      args.where?.AND?.some((c) => c?.launchBoostPaidAt) ? rows : []
    );
    process.env.CATEGORY_SPONSORS_JSON = JSON.stringify([sponsor('s')]);
    const result = await categoryDirectoryPage({ category: 'Finance', page: 1, pageSize: 24 });
    expect(result.listings.map((l) => l.id)).toEqual(['b']);
  });
});
