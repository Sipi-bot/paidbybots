import { isPublicListing, publicListingWhere } from '@/lib/listing-kind';

describe('public listing visibility', () => {
  it('includes strictly Verified 402 rows only', () => {
    expect(publicListingWhere()).toEqual({ verified402: true });
    expect(isPublicListing({ verified402: true, listingKind: 'x402', checkStatus: 'valid' })).toBe(true);
    expect(isPublicListing({ verified402: false, listingKind: 'mcp_free', checkStatus: 'live_free' })).toBe(false);
    expect(isPublicListing({ verified402: false, listingKind: 'api_free', checkStatus: 'live_free' })).toBe(false);
    expect(isPublicListing({ verified402: false, listingKind: 'mcp_free', checkStatus: 'not_probed' })).toBe(false);
    expect(isPublicListing({ verified402: false, listingKind: 'x402', checkStatus: 'invalid' })).toBe(false);
    expect(isPublicListing({ verified402: false, listingKind: 'x402', checkStatus: 'valid' })).toBe(false);
  });
});
