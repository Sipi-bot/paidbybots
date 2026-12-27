import { map402IndexService, mapWellKnownX402 } from '@/lib/importers/map';
import { sampleUrlsFromRawManifest, versionFromRawManifest } from '@/lib/health-report';
import { rotationOffset, SELLER_ORIGINS } from '@/lib/ingest-sync';

describe('well-known manifest mapping', () => {
  it('keeps category, priceUsdc, POST method and USDC asset symbol', () => {
    const rows = mapWellKnownX402({ resources: [{
      url: 'https://sipiteno.com/api/x402/agent-payee-checks',
      description: 'Payee checks', category: 'payee', method: 'POST', priceUsdc: 0.02, x402Version: 2,
      accepts: [{ scheme: 'exact', network: 'eip155:8453', amount: '20000', asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', payTo: '0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85' }],
    }] }, 'https://sipiteno.com/.well-known/x402');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ category: 'payee', method: 'POST', priceUsd: '0.02', priceAtomic: '20000', asset: 'USDC', name: 'agent-payee-checks', x402Version: '2' });
  });
  it('maps bare URL-string resources on the same origin', () => {
    const rows = mapWellKnownX402({ version: 1, resources: [
      'https://www.gero.uz/api/x402/verify_invoice',
      'https://evil.example/api/x402/a',
    ] }, 'https://www.gero.uz/.well-known/x402');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ endpointUrl: 'https://www.gero.uz/api/x402/verify_invoice', name: 'verify_invoice', hasWellKnownX402: true });
  });
  it('seller origins cover the warm verified sellers', () => {
    for (const origin of ['https://spec72.dev', 'https://api.speechischeap.com', 'https://arcanumfleet.com', 'https://www.gero.uz', 'https://api.clobradar.com']) {
      expect(SELLER_ORIGINS).toContain(origin);
    }
  });
  it('rejects cross-host manifest entries', () => {
    const rows = mapWellKnownX402({ resources: [{ url: 'https://evil.example/api/x402/a', priceUsdc: 0.01 }] }, 'https://sipiteno.com/.well-known/x402');
    expect(rows).toHaveLength(0);
  });
  it('skips bazaar provenance from 402 index', () => {
    expect(map402IndexService({ url: 'https://a.example/x', source: 'bazaar' })).toBeNull();
  });
});

describe('health raw manifest fallback', () => {
  it('extracts urls and version from truncated manifest text', () => {
    const raw = '{"x402Version":2,"resources":[{"url":"https://sipiteno.com/api/x402/fx-rate"},{"url":"https://other.example/x"}';
    expect(sampleUrlsFromRawManifest(raw, 'sipiteno.com')).toEqual(['https://sipiteno.com/api/x402/fx-rate']);
    expect(versionFromRawManifest(raw)).toBe('2');
  });
});

describe('rotation offset', () => {
  it('stays inside the catalog', () => {
    const off = rotationOffset(new Date('2026-12-27T18:00:00Z'));
    expect(off).toBeGreaterThanOrEqual(0);
    expect(off).toBeLessThan(75010);
  });
});
