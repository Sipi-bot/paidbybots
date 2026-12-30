import { createElement, type ReactNode, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Listing } from '@prisma/client';
import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { prisma } from '@/lib/db';
import { ListingCard } from '@/components/ListingCard';
import ListingPage from '@/app/listing/[id]/page';
import { callDirectoryTool } from '@/lib/mcp-directory';
import { visiblePayment } from '@/lib/source-attribution';
import { atomicToDecimal, decimalToAtomic } from '@/lib/payment-display';
import { priceToAtomic, toFirstPartyRow } from '@/lib/importers/map';
import { listPaymentOptions, captureRawChallenge } from '@/lib/x402-probe';

jest.mock('@/lib/db', () => ({ prisma: {} }));
jest.mock('@/lib/revshare/partners', () => ({
  findPartnerForListing: jest.fn(async () => null),
  referralUrl: jest.fn(() => null),
}));
jest.mock('next/link', () => {
  return function Link({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
    return createElement('a', { href, className }, children);
  };
});

const BSC = 'eip155:56';
const BSC_USDC = '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d';
const PAY_TO = '0xd9f5d6c343cd83e1b35d5ae4039a1213cb9c3ef2';
const URL_BSC = 'https://bsc-seller.example/api';

function makeListing(overrides: Partial<Listing> = {}): Listing {
  return {
    id: 'lst_bsc',
    endpointUrl: URL_BSC,
    method: 'GET',
    name: 'BSC service',
    description: 'BSC-only service',
    category: null,
    priceUsd: '0.01',
    priceAtomic: '10000000000000000',
    asset: 'USDC',
    network: BSC,
    payTo: PAY_TO,
    scheme: 'exact',
    x402Version: 'v2',
    operatorType: 'third_party',
    source: 'seller_submission',
    sourceLicense: null,
    sourceUrl: null,
    additionalSources: null,
    claimed: false,
    claimedAt: null,
    claimMethod: null,
    claimProof: null,
    sellerContact: null,
    sellerWebsite: null,
    termsUrl: null,
    privacyUrl: null,
    contactEmail: null,
    sanctionsScreen: null,
    sanctionsPass: null,
    hasOpenapi: false,
    hasWellKnownX402: false,
    hasLlmsTxt: false,
    hasArd: false,
    listingKind: 'x402',
    verified402: true,
    lastCheckedAt: new Date('2026-12-30T10:00:00Z'),
    checkStatus: 'valid',
    checkMessage: null,
    checkReport: null,
    priceMatchesListing: null,
    payToStableSince: null,
    sponsored: false,
    featuredPaidTx: null,
    observedAt: new Date('2026-12-30T10:00:00Z'),
    submittedAt: new Date('2026-12-30T10:00:00Z'),
    updatedAt: new Date('2026-12-30T10:00:00Z'),
    ...overrides,
  } as Listing;
}

let current: Listing;
let mock: MockAdapter;

beforeEach(() => {
  current = makeListing();
  (prisma as unknown as Record<string, unknown>).listing = {
    findUnique: jest.fn(async () => current),
    findMany: jest.fn(async () => [current]),
  };
  mock = new MockAdapter(axios);
  const body = { x402Version: 2, accepts: [{ scheme: 'exact', network: BSC, amount: '10000000000000000', asset: BSC_USDC, payTo: PAY_TO }] };
  mock.onGet(URL_BSC).reply(402, body, { 'payment-required': Buffer.from(JSON.stringify(body)).toString('base64') });
});

afterEach(() => mock.restore());

describe.each([
  ['after recheck', {}],
  ['stored before the fix', { asset: BSC_USDC, priceUsd: '10000000000000000' }],
] as Array<[string, Partial<Listing>]>)('BSC USDC listing %s', (_label, overrides) => {
  beforeEach(() => {
    current = makeListing(overrides);
  });

  it('shows 0.01 in get_quote', async () => {
    const result = await callDirectoryTool('get_quote', { url: URL_BSC });
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent?.accepts).toEqual([
      expect.objectContaining({ price: '0.01', asset: 'USDC', network: BSC }),
    ]);
  });

  it('shows 0.01 in search_apis', async () => {
    const result = await callDirectoryTool('search_apis', { query: 'BSC', max_price_usd: 0.01 });
    expect(result.structuredContent?.apis).toEqual([
      expect.objectContaining({ price_usd: '0.01', asset: 'USDC', networks: [BSC] }),
    ]);
  });

  it('shows 0.01 on the listing card', () => {
    const html = renderToStaticMarkup(createElement(ListingCard, { listing: current }));
    expect(html).toContain('0.01');
    expect(html).not.toContain('10000000000');
  });

  it('shows 0.01 on the listing page', async () => {
    const page = await ListingPage({ params: Promise.resolve({ id: current.id }) });
    const html = renderToStaticMarkup(page as ReactElement);
    expect(html).toMatch(/0\.01(?:<!-- -->)?<!-- --> USDC|0\.01[^<]*USDC/);
    expect(html).not.toContain('>10000000000');
  });
});

describe('network-aware price conversion', () => {
  it('converts BSC USDC both ways with 18 decimals', () => {
    expect(atomicToDecimal('10000000000000000', 'USDC', BSC)).toBe('0.01');
    expect(atomicToDecimal('10000000000000000', BSC_USDC)).toBe('0.01');
    expect(decimalToAtomic('0.01', 'USDC', BSC)).toBe('10000000000000000');
    expect(decimalToAtomic('0.01', BSC_USDC)).toBe('10000000000000000');
    expect(priceToAtomic('0.25', 'USDC', 'bsc')).toBe('250000000000000000');
    expect(toFirstPartyRow({ endpointUrl: URL_BSC, priceUsd: '0.01', asset: 'USDC', network: BSC }).priceAtomic)
      .toBe('10000000000000000');
  });

  it('keeps 6 decimals for Base USDC', () => {
    expect(decimalToAtomic('0.01', 'USDC', 'eip155:8453')).toBe('10000');
    expect(decimalToAtomic('0.01', 'USDC')).toBe('10000');
    expect(visiblePayment(makeListing({ network: 'eip155:8453', priceAtomic: '10000' })).price).toBe('0.01');
  });

  it('keeps payment options that differ by scheme', () => {
    const base = { scheme: 'exact', network: 'eip155:8453', amount: '10000', asset: 'USDC', payTo: PAY_TO };
    expect(listPaymentOptions([base, { ...base }, { ...base, scheme: 'upto' }])).toHaveLength(2);
  });

  it('returns body-only raw challenges and caps raw challenges at 4 KB', () => {
    expect(captureRawChallenge({ x402Version: 1, accepts: [] }, undefined)).toEqual({
      payment_required: null,
      body: '{"x402Version":1,"accepts":[]}',
      truncated: false,
    });
    const big = Buffer.from(JSON.stringify({ x402Version: 2, description: 'x'.repeat(10000) })).toString('base64');
    const raw = captureRawChallenge(undefined, big);
    expect(raw?.truncated).toBe(true);
    expect(Buffer.byteLength(raw?.payment_required ?? '')).toBeLessThanOrEqual(4096);

    const dirty = Buffer.from(JSON.stringify({ description: 'a\u202eb\u0007c' })).toString('base64');
    const cleaned = captureRawChallenge(undefined, dirty);
    expect(JSON.parse(Buffer.from(cleaned?.payment_required ?? '', 'base64').toString('utf8'))).toEqual({ description: 'abc' });
  });
});

