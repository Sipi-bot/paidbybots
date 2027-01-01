import {
  compareDeclaredVsLive,
  formatMismatchFields,
  parseMismatchFields,
  parsePriceUsd,
  transparencyStatusLabel,
  TRANSPARENCY_BADGE_LABEL,
} from '@/lib/price-transparency';
import { catalogTransparencyFilter, transparencyWhere } from '@/lib/catalog';

describe('price transparency', () => {
  test('match: declared equals live across all fields', () => {
    const terms = { priceUsd: '0.01', asset: 'USDC', network: 'eip155:8453', payTo: '0xABC' };
    const result = compareDeclaredVsLive(terms, { ...terms, payTo: '0xabc' });
    expect(result.status).toBe('match');
    expect(result.mismatches).toEqual([]);
    expect(formatMismatchFields(result.mismatches)).toBeNull();
  });

  test('mismatch: amount differs and is reported with both values', () => {
    const result = compareDeclaredVsLive(
      { priceUsd: '0.01', asset: 'USDC', network: 'eip155:8453', payTo: '0xabc' },
      { priceUsd: '0.05', asset: 'USDC', network: 'eip155:8453', payTo: '0xabc' }
    );
    expect(result.status).toBe('mismatch');
    expect(result.mismatches).toEqual(['amount']);
    expect(result.declaredPriceUsd).toBe('0.01');
    expect(result.livePriceUsd).toBe('0.05');
    expect(formatMismatchFields(result.mismatches)).toBe('amount');
    expect(parseMismatchFields('amount,payTo')).toEqual(['amount', 'payTo']);
  });

  test('mismatch: network and payTo changes are caught', () => {
    const result = compareDeclaredVsLive(
      { priceUsd: '0.01', asset: 'USDC', network: 'eip155:8453', payTo: '0xaaaa' },
      { priceUsd: '0.01', asset: 'usdc', network: 'eip155:84532', payTo: '0xbbbb' }
    );
    expect(result.status).toBe('mismatch');
    expect(result.mismatches).toEqual(['network', 'payTo']);
  });

  test('asset name comparison is case-insensitive', () => {
    const result = compareDeclaredVsLive(
      { priceUsd: '0.01', asset: 'USDC', network: 'eip155:8453', payTo: '0xabc' },
      { priceUsd: '0.01', asset: 'usdc', network: 'eip155:8453', payTo: '0xabc' }
    );
    expect(result.status).toBe('match');
  });

  test('no live 402: status no_402, nothing compared', () => {
    const result = compareDeclaredVsLive(
      { priceUsd: '0.01', asset: 'USDC', network: 'eip155:8453', payTo: '0xabc' },
      null
    );
    expect(result.status).toBe('no_402');
    expect(result.mismatches).toEqual([]);
    expect(transparencyStatusLabel('no_402')).toContain('No valid 402');
  });

  test('no declared snapshot yet: status unknown', () => {
    const result = compareDeclaredVsLive(null, {
      priceUsd: '0.01',
      asset: 'USDC',
      network: 'eip155:8453',
      payTo: '0xabc',
    });
    expect(result.status).toBe('unknown');
  });

  test('parsePriceUsd handles junk', () => {
    expect(parsePriceUsd('0.05')).toBe(0.05);
    expect(parsePriceUsd('')).toBeNull();
    expect(parsePriceUsd(null)).toBeNull();
    expect(parsePriceUsd('abc')).toBeNull();
  });

  test('badge label is the green Price Transparent badge', () => {
    expect(TRANSPARENCY_BADGE_LABEL).toBe('Price Transparent');
  });

  test('catalog transparency filter parses query params', () => {
    const params = (v: string | null) => ({ get: () => v });
    expect(catalogTransparencyFilter(params('1'))).toBe(true);
    expect(catalogTransparencyFilter(params('true'))).toBe(true);
    expect(catalogTransparencyFilter(params('0'))).toBe(false);
    expect(catalogTransparencyFilter(params(null))).toBeNull();
    expect(catalogTransparencyFilter(params('junk'))).toBeNull();
  });

  test('transparencyWhere builds prisma filters', () => {
    expect(transparencyWhere(null)).toEqual({});
    expect(transparencyWhere(true)).toEqual({ priceMatchesListing: true });
    expect(transparencyWhere(false)).toEqual({
      OR: [{ priceMatchesListing: false }, { priceMatchesListing: null, checkStatus: { in: ['invalid', 'error'] } }],
    });
  });
});
