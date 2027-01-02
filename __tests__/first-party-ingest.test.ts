import fs from 'fs';
import os from 'os';
import path from 'path';
import type { PrismaClient } from '@prisma/client';
import seedRoutes from '@/data/first-party-routes.json';
import { seedFirstPartyFromFile } from '@/scripts/seed-first-party';
import { importOriginFiles } from '@/lib/importers/fetch';
import { FIRST_PARTY_FETCH_TIMEOUT_MS, FIRST_PARTY_MAX_BYTES } from '@/lib/importers/first-party-manifest';
import { upsertListing, type StoredAttribution } from '@/lib/importers/persist';
import { RequestBudget, type ImportRow } from '@/lib/importers/types';

const ORIGIN = 'https://sipiteno.com';
const COMPACT = ORIGIN + '/.well-known/x402';
const FULL = ORIGIN + '/.well-known/x402.json';
const WALLET = '0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2';
const RETIRED = '0x' + 'E30F9CF88D8AA89B7265685318A7AB085D8E4B85';
const OTHER = '0x1111111111111111111111111111111111111111';
const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

type Accept = { scheme: string; network: string; amount: string; asset: string; payTo: string };
type Resource = { url: string; method: string; description: string; accepts: Accept[]; category?: string };
type Manifest = { x402Version: number; payTo: string; resources: Resource[] };

function accept(amount: string, payTo = WALLET): Accept {
  return { scheme: 'exact', network: 'eip155:8453', amount, asset: BASE_USDC, payTo };
}

function small(count = 3): Manifest {
  return {
    x402Version: 2,
    payTo: WALLET,
    resources: Array.from({ length: count }, (_, i) => ({
      url: ORIGIN + '/api/x402/tool-' + i,
      method: i === 1 ? 'POST' : 'GET',
      description: 'Short tool ' + i,
      accepts: [accept(String(5000 * (i + 1)))],
    })),
  };
}

function fullOf(compact: Manifest): Manifest {
  return {
    x402Version: 2,
    payTo: WALLET,
    resources: compact.resources.map((r, i) => ({
      ...r,
      description: 'Full description of tool ' + i + '. Details follow.',
      category: 'new-category',
      accepts: [
        { scheme: 'exact', network: 'eip155:56', amount: '5000000000000000', asset: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', payTo: WALLET },
        ...r.accepts.map((a) => ({ ...a })),
      ],
    })),
  };
}

type Stored = StoredAttribution & Record<string, unknown> & { id: string; endpointUrl: string };

class MemoryDb {
  rows = new Map<string, Stored>();
  writes = 0;
  listing = {
    findUnique: async ({ where }: { where: { endpointUrl: string } }) => this.rows.get(where.endpointUrl) ?? null,
    findMany: async () => [],
    create: async ({ data }: { data: Record<string, unknown> }) => {
      this.writes += 1;
      const row = { ...data, id: String(this.writes) + ':' + String(data.endpointUrl) } as unknown as Stored;
      this.rows.set(row.endpointUrl, row);
      return row;
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      this.writes += 1;
      const row = Array.from(this.rows.values()).find((r) => r.id === where.id)!;
      for (const [key, value] of Object.entries(data)) {
        if (value !== undefined) row[key] = value;
      }
      return row;
    },
  };
}

let compact: Manifest;
let full: Manifest;
let overrides: Record<string, () => Promise<Response>>;
let requested: string[];
let db: MemoryDb;
let errors: jest.SpyInstance;

beforeEach(() => {
  compact = small();
  full = fullOf(compact);
  overrides = {};
  requested = [];
  db = new MemoryDb();
  errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const fetchImpl = async (input: string): Promise<Response> => {
  const url = String(input);
  requested.push(url);
  if (overrides[url]) return overrides[url]();
  if (url === COMPACT) return new Response(JSON.stringify(compact), { status: 200 });
  if (url === FULL) return new Response(JSON.stringify(full), { status: 200 });
  if (url.endsWith('/llms.txt')) return new Response('listing', { status: 200 });
  if (url === 'https://seller.example/.well-known/x402') {
    return new Response(JSON.stringify({ resources: [{
      url: 'https://seller.example/api/paid',
      description: 'Seller description',
      accepts: [accept('10000', OTHER)],
    }] }), { status: 200 });
  }
  return new Response('not found', { status: 404 });
};

async function run(extraSellers = false, maxRequests = 20) {
  return importOriginFiles({
    origins: [ORIGIN, ...(extraSellers ? [['https://seller.example/.well-known/x402']] : [])],
    firstPartyOrigins: [ORIGIN],
    fetchImpl,
    budget: new RequestBudget(maxRequests, 0, async () => undefined),
    save: (row: ImportRow) => upsertListing(db, row),
  });
}

async function seedExisting() {
  // Seed the stored listings with full text, as the production build does.
  for (const r of full.resources) {
    await db.listing.create({ data: {
      endpointUrl: r.url, name: r.url.split('/').pop(), description: r.description,
      category: 'stored-category', operatorType: 'first_party', claimed: true,
      verified402: true, payTo: WALLET.toLowerCase(), priceUsd: '0.005', priceAtomic: r.accepts[1].amount,
    } });
  }
  db.writes = 0;
}

function descriptions() {
  return Object.fromEntries(Array.from(db.rows.values()).map((r) => [r.endpointUrl, r.description]));
}

function expectSkipped(before: Record<string, unknown>, reason: RegExp) {
  expect(db.writes).toBe(0);
  expect(descriptions()).toEqual(before);
  expect(errors).toHaveBeenCalledWith(expect.stringMatching(reason));
}

describe('first-party ingest from the full manifest', () => {
  it('imports full descriptions and only Base payment terms', async () => {
    await seedExisting();
    for (const row of db.rows.values()) row.description = 'Previously shortened';
    const report = await run();
    expect(requested).toEqual([ORIGIN + '/llms.txt', COMPACT, FULL]);
    expect(report).toMatchObject({ created: 0, updated: 3, requests: 3, stoppedReason: null });
    for (const r of full.resources) {
      expect(db.rows.get(r.url)).toMatchObject({
        description: r.description,
        method: r.method,
        network: 'eip155:8453',
        priceAtomic: r.accepts[1].amount,
        payTo: WALLET.toLowerCase(),
        category: 'stored-category',
        operatorType: 'first_party',
        sourceUrl: FULL,
        hasLlmsTxt: true,
        x402Version: '2',
      });
    }
  });

  it('leaves every seeded description intact after repeated hourly runs', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pbb-ingest-'));
    const file = path.join(dir, 'seed.json');
    try {
      const selected = seedRoutes.filter((r) => new URL(r.endpointUrl).origin === ORIGIN);
      fs.writeFileSync(file, JSON.stringify(selected));
      const seeded = await seedFirstPartyFromFile(file, db as unknown as PrismaClient);
      expect(seeded.created).toBe(selected.length);
      const before = descriptions();
      full = {
        x402Version: 2, payTo: WALLET,
        resources: selected.map((r) => ({
          url: r.endpointUrl, method: r.method || 'GET',
          description: r.description,
          accepts: [accept(r.priceAtomic), {
            scheme: 'exact', network: 'eip155:56', amount: '1', asset: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', payTo: WALLET,
          }],
        })),
      };
      compact = {
        x402Version: 2, payTo: WALLET,
        resources: full.resources.map((r) => ({ ...r, description: 'Sipiteno short name', accepts: [r.accepts[0]] })),
      };
      full.resources[1].description = '';
      for (let i = 0; i < 2; i++) {
        const report = await run();
        expect(report.updated).toBe(selected.length);
        expect(descriptions()).toEqual(before);
      }
      expect(selected.length).toBeGreaterThan(500);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each<[string, () => void, RegExp]>([
    ['missing route in full manifest', () => { full.resources.pop(); }, /route set mismatch/],
    ['missing route in compact manifest', () => { compact.resources.pop(); }, /route set mismatch/],
    ['different route with the same count', () => { full.resources[2].url = ORIGIN + '/api/x402/other'; }, /route set mismatch/],
    ['price', () => { full.resources[2].accepts[1].amount = '999'; }, /price mismatch/],
    ['duplicate route', () => { full.resources.push(full.resources[0]); }, /duplicate Base route/],
  ])('skips the whole update on mismatch: %s', async (_name, change, reason) => {
    await seedExisting();
    const before = descriptions();
    change();
    const report = await run();
    expectSkipped(before, reason);
    expect(report.stoppedReason).toMatch(/first-party update skipped/);
  });

  it.each(['compact', 'full'])('skips when %s and the other manifest declare different wallets', async (which) => {
    await seedExisting();
    const before = descriptions();
    if (which === 'compact') compact.resources[1].accepts[0].payTo = OTHER;
    else full.resources[1].accepts[1].payTo = OTHER;
    await run();
    expectSkipped(before, /payTo/);
  });

  it.each([OTHER, RETIRED, ''])('never imports a first-party wallet other than the operator wallet (%s)', async (wallet) => {
    await seedExisting();
    const before = descriptions();
    compact.resources[2].accepts[0].payTo = wallet;
    full.resources[2].accepts[1].payTo = wallet;
    await run();
    expectSkipped(before, wallet === RETIRED ? /rejected retired payTo/ : /payTo/);
    for (const row of db.rows.values()) expect(row.payTo).toBe(WALLET.toLowerCase());
  });

  it('rejects the retired wallet on a non-Base payment and in manifest defaults', async () => {
    await seedExisting();
    const before = descriptions();
    full.resources[0].accepts[0].payTo = RETIRED;
    await run();
    expectSkipped(before, /rejected retired payTo/);

    errors.mockClear();
    full = fullOf(compact);
    full.payTo = RETIRED;
    await run();
    expectSkipped(before, /rejected retired payTo/);
  });

  it('rejects a resource-level wallet that differs from the Base payment', async () => {
    await seedExisting();
    const before = descriptions();
    Object.assign(full.resources[0], { payTo: OTHER });
    await run();
    expectSkipped(before, /payTo/);
  });

  it.each<[string, string, () => Promise<Response>]>([
    ['full HTTP error', FULL, async () => new Response('bad', { status: 503 })],
    ['compact HTTP error', COMPACT, async () => new Response('bad', { status: 500 })],
    ['network error', FULL, async () => { throw new Error('network down'); }],
    ['redirect', FULL, async () => new Response(null, { status: 302, headers: { location: COMPACT } })],
    ['invalid JSON', FULL, async () => new Response('{broken', { status: 200 })],
    ['invalid structure', FULL, async () => new Response('{}', { status: 200 })],
    ['interrupted body', FULL, async () => new Response(new ReadableStream({
      start(controller) { controller.error(new Error('body interrupted')); },
    }), { status: 200 })],
    ['oversized declared body', FULL, async () => new Response('{}', {
      status: 200, headers: { 'content-length': String(FIRST_PARTY_MAX_BYTES + 1) },
    })],
    ['oversized streamed body', FULL, async () => new Response(new Uint8Array(FIRST_PARTY_MAX_BYTES + 1), { status: 200 })],
  ])('preserves stored descriptions after %s', async (_name, url, response) => {
    await seedExisting();
    const before = descriptions();
    overrides[url] = response;
    await run();
    expectSkipped(before, /skipped first-party update/);
  });

  it('times out a stalled response and stops the request', async () => {
    await seedExisting();
    const before = descriptions();
    const realSetTimeout = global.setTimeout;
    const timeouts: Array<() => void> = [];
    jest.spyOn(global, 'setTimeout').mockImplementation(((handler: () => void, ms?: number, ...args: unknown[]) => {
      if (ms === FIRST_PARTY_FETCH_TIMEOUT_MS) {
        timeouts.push(handler);
        return realSetTimeout(() => undefined, 0);
      }
      return realSetTimeout(handler, ms, ...args);
    }) as unknown as typeof setTimeout);
    let signal: AbortSignal | null | undefined;
    const pending = importOriginFiles({
      origins: [ORIGIN], firstPartyOrigins: [ORIGIN],
      fetchImpl: (input, init) => {
        if (input === FULL) {
          signal = init?.signal;
          return new Promise<Response>(() => undefined);
        }
        return fetchImpl(input);
      },
      budget: new RequestBudget(10, 0),
      save: (row) => upsertListing(db, row),
    });
    for (let i = 0; i < 20 && !signal; i++) await new Promise((resolve) => setImmediate(resolve));
    expect(signal).toBeDefined();
    timeouts[timeouts.length - 1]();
    const report = await pending;
    expect(signal?.aborted).toBe(true);
    expect(report.stoppedReason).toMatch(/timeout/);
    expectSkipped(before, /timeout/);
  });

  it('accepts a full manifest larger than 3.6 MB', async () => {
    const padded = JSON.stringify({ ...full, padding: 'x'.repeat(3_700_000) });
    overrides[FULL] = async () => new Response(padded, { status: 200 });
    const report = await run();
    expect(report.created).toBe(3);
    expect(db.rows.get(full.resources[0].url)?.description).toBe(full.resources[0].description);
  });

  it('skips when the request budget cannot fetch both manifests', async () => {
    await seedExisting();
    const before = descriptions();
    await run(false, 2);
    expectSkipped(before, /request budget exhausted/);
  });

  it('continues with non-first-party sellers using their own compact manifest and wallets', async () => {
    const report = await run(true);
    expect(report.created).toBe(4);
    expect(requested.filter((u) => u.startsWith('https://seller.example'))).toEqual([
      'https://seller.example/llms.txt',
      'https://seller.example/.well-known/x402',
    ]);
    expect(db.rows.get('https://seller.example/api/paid')).toMatchObject({
      description: 'Seller description', payTo: OTHER, operatorType: 'third_party',
    });

    db = new MemoryDb();
    full.resources[0].accepts[1].amount = '1';
    await run(true);
    expect(Array.from(db.rows.keys())).toEqual(['https://seller.example/api/paid']);
  });
});
