import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Listing } from '@prisma/client';
import { ListingCard, titleRowClass, titleTextClass, verifiedBadgeClass } from '@/components/ListingCard';

jest.mock('next/link', () => {
  return function Link({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
    return createElement('a', { href, className }, children);
  };
});

function listing(endpointUrl: string): Listing {
  return {
    id: 'lst_long',
    launchBoostPaidAt: null,
    endpointUrl,
    method: 'GET',
    name: null,
    description: null,
    category: null,
    priceUsd: '0.01',
    priceAtomic: '10000',
    asset: 'USDC',
    network: 'eip155:8453',
    payTo: '0x1111111111111111111111111111111111111111',
    scheme: 'exact',
    x402Version: 'v2',
    operatorType: 'third_party',
    source: 'seller_submission',
    sourceLicense: 'Public',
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
    lastCheckedAt: new Date('2026-12-10T12:00:00.000Z'),
    checkStatus: 'valid',
    checkMessage: null,
    checkReport: null,
    priceMatchesListing: null,
    declaredPriceUsd: null,
    declaredAsset: null,
    declaredNetwork: null,
    declaredPayTo: null,
    priceMismatchFields: null,
    payToStableSince: null,
    listingPayToHistory: null,
    payToChangeable: null,
    sponsored: false,
    featuredPaidTx: null,
    observedAt: new Date('2026-12-10T12:00:00.000Z'),
    submittedAt: new Date('2026-12-10T12:00:00.000Z'),
    updatedAt: new Date('2026-12-10T12:00:00.000Z'),
  };
}

describe('listing card badge', () => {
  it('keeps a long title inside the card and the verified badge on one line', () => {
    const url = 'https://agent.massive.com/stocks/filings/vX/form-4';
    const html = renderToStaticMarkup(createElement(ListingCard, { listing: listing(url) }));
    expect(html).toContain(url);
    expect(html).toContain('Verified · 10 Dec 2026');
    expect(titleRowClass).toContain('flex-wrap');
    expect(titleRowClass).toContain('min-w-0');
    expect(titleTextClass).toContain('min-w-0');
    expect(titleTextClass).toContain('overflow-wrap:anywhere');
    expect(verifiedBadgeClass).toContain('shrink-0');
    expect(verifiedBadgeClass).toContain('whitespace-nowrap');

    const row = html.match(/<div class="([^"]*)">\s*<h3/)?.[1] ?? '';
    const title = html.match(/<h3 class="([^"]*)">/)?.[1] ?? '';
    const badge = html.match(/<span class="([^"]*)">Verified/)?.[1] ?? '';
    expect(row).toContain('flex-wrap');
    expect(row).toContain('min-w-0');
    expect(title).toContain('min-w-0');
    expect(title).toContain('basis-[18rem]');
    expect(title).toContain('overflow-wrap:anywhere');
    expect(badge).toContain('shrink-0');
    expect(badge).toContain('whitespace-nowrap');
    expect(html).toContain('w-full min-w-0 max-w-full');
    expect(html).not.toContain('Sponsored');
  });

  it('shows a Sponsored badge on third-party cards when sponsored is true', () => {
    const sponsored = { ...listing('https://api.example.com/paid'), sponsored: true, name: 'Boosted API' };
    const html = renderToStaticMarkup(createElement(ListingCard, { listing: sponsored }));
    expect(html).toContain('Sponsored');
    expect(html).toContain('Boosted API');
  });

  it('shows paid x402 (MCP) on a verified JSON-RPC listing', () => {
    const paidMcp = {
      ...listing('https://vimplement-tools.pages.dev/api/x402/mcp'),
      method: 'mcp-jsonrpc',
      name: 'Vimplement MCP',
    };
    const html = renderToStaticMarkup(createElement(ListingCard, { listing: paidMcp }));
    expect(html).toContain('paid x402 (MCP)');
    expect(html).toContain('0.01 USDC');
  });

  it('shows a free MCP label instead of a Verified badge', () => {
    const free = {
      ...listing('https://mcp.example/mcp'),
      listingKind: 'mcp_free',
      verified402: false,
      checkStatus: 'live_free',
      name: 'Free MCP',
      priceUsd: null,
      priceAtomic: null,
      asset: null,
      network: null,
      payTo: null,
    };
    const html = renderToStaticMarkup(createElement(ListingCard, { listing: free }));
    expect(html).toContain('Live MCP server (free)');
    expect(html).not.toContain('Verified');
  });

  it('shows a free API label instead of a Verified 402 badge', () => {
    const free = {
      ...listing('https://api.example/v1/duty'),
      listingKind: 'api_free',
      verified402: false,
      checkStatus: 'live_free',
      name: 'Free API',
      priceUsd: null,
      priceAtomic: null,
      asset: null,
      network: null,
      payTo: null,
    };
    const html = renderToStaticMarkup(createElement(ListingCard, { listing: free }));
    expect(html).toContain('Live API (no x402)');
    expect(html).not.toContain('Verified');
  });

  it('shows a Kaspa price and network without assuming USDC', () => {
    const kaspa = {
      ...listing('https://gw.kasgate.app/p/kas-price'),
      name: 'KAS price feed',
      priceUsd: '0.6',
      priceAtomic: '60000000',
      asset: 'KAS',
      network: 'kaspa:mainnet',
      payTo: 'kaspa:pzef8e0msgwqg9ez225j3mrk33zwvmqs2gndugwhqwmk9p465je8ggjzpj9u5',
    };
    const html = renderToStaticMarkup(createElement(ListingCard, { listing: kaspa }));
    expect(html).toContain('0.6 KAS');
    expect(html).toContain('Kaspa mainnet');
    expect(html).not.toContain('USDC');
  });

  it('does not mark first-party cards as Sponsored', () => {
    const firstParty = {
      ...listing('https://sipiteno.com/x402'),
      operatorType: 'first_party',
      sponsored: true,
      name: 'Ours',
    };
    const html = renderToStaticMarkup(createElement(ListingCard, { listing: firstParty }));
    expect(html).not.toContain('Sponsored');
    expect(html).toContain('Operated by Sipiteno (us)');
  });

  it('shows atomic micro units as a decimal price, not 250000 USDC', () => {
    const shelf = {
      ...listing('https://baseguard.xyz/api/v1/mcp-security-eval'),
      name: 'mcp-security-eval',
      priceUsd: '250000',
      priceAtomic: '250000',
      sponsored: true,
    };
    const html = renderToStaticMarkup(createElement(ListingCard, { listing: shelf }));
    expect(html).toContain('0.25 USDC');
    expect(html).not.toContain('250000 USDC');
  });
});
