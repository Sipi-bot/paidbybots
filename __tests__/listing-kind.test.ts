import { isPublicListing, publicListingWhere } from '@/lib/listing-kind';

describe('public listing visibility', () => {
  it('includes verified x402 rows and live free rows', () => {
    expect(publicListingWhere()).toEqual({
      OR: [
        { verified402: true },
        { listingKind: { in: ['mcp_free', 'api_free'] }, checkStatus: 'live_free' },
      ],
    });
    expect(isPublicListing({ verified402: true, listingKind: 'x402', checkStatus: 'valid' })).toBe(true);
    expect(isPublicListing({ verified402: false, listingKind: 'mcp_free', checkStatus: 'live_free' })).toBe(true);
    expect(isPublicListing({ verified402: false, listingKind: 'api_free', checkStatus: 'live_free' })).toBe(true);
    expect(isPublicListing({ verified402: false, listingKind: 'mcp_free', checkStatus: 'not_probed' })).toBe(false);
    expect(isPublicListing({ verified402: false, listingKind: 'x402', checkStatus: 'invalid' })).toBe(false);
  });
});
