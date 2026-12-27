import {
  ATTRIBUTION_HEADER,
  SIGNED_RECEIPT_SCHEMA,
  discoveryAttribution,
  makeAttributionMarker,
  parseAttributionMarker,
  resolveAttributionMarker,
} from '@/lib/attribution-spec';
import { bazaarListingFields } from '@/lib/bazaar-listing';

describe('attribution marker', () => {
  it('builds and parses pbb_<seller>_<campaign>_<nonce>', () => {
    const marker = makeAttributionMarker('Example Seller', 'referral', '0123456789abcdef0123456789abcdef');
    expect(marker).toBe('pbb_example-seller_referral_0123456789abcdef0123456789abcdef');
    expect(parseAttributionMarker(marker)).toEqual({
      seller: 'example-seller',
      campaign: 'referral',
      nonce: '0123456789abcdef0123456789abcdef',
      value: marker,
    });
  });

  it('rejects underscores in segments, short nonces, and invented shapes', () => {
    expect(parseAttributionMarker('pbb_example_seller_referral_0123456789abcdef')).toBeNull();
    expect(parseAttributionMarker('pbb_example_referral_short')).toBeNull();
    expect(parseAttributionMarker('example_referral_0123456789abcdef')).toBeNull();
    expect(parseAttributionMarker(null)).toBeNull();
  });

  it('forwards a supplied marker only for the same seller', () => {
    const supplied = 'pbb_nexus_test_0123456789abcdef0123456789abcdef';
    expect(resolveAttributionMarker({ supplied, seller: 'nexus', campaign: 'referral' })).toBe(supplied);
    const replaced = resolveAttributionMarker({ supplied, seller: 'kristo', campaign: 'mcp' });
    expect(parseAttributionMarker(replaced)?.seller).toBe('kristo');
    expect(parseAttributionMarker(replaced)?.campaign).toBe('mcp');
  });
});

describe('discovery attribution flag', () => {
  it('defaults revshare_ready to false with header and spec url', () => {
    expect(discoveryAttribution('https://paidbybots.com')).toEqual({
      header: ATTRIBUTION_HEADER,
      spec_url: 'https://paidbybots.com/attribution-spec',
      revshare_ready: false,
    });
    expect(discoveryAttribution('https://paidbybots.com/', true).revshare_ready).toBe(true);
  });

  it('is present on bazaar listing fields', () => {
    const fields = bazaarListingFields({
      endpointUrl: 'https://api.example.com/paid',
      method: 'GET',
      description: 'Example',
      x402Version: 'v2',
      scheme: 'exact',
      network: 'eip155:8453',
      priceAtomic: '10000',
      asset: 'USDC',
      payTo: '0x0000000000000000000000000000000000000001',
      verified402: true,
    });
    expect(fields.attribution.header).toBe('X-PaidByBots-Ref');
    expect(fields.attribution.spec_url).toContain('/attribution-spec');
    expect(fields.attribution.revshare_ready).toBe(false);
  });

});

describe('signed receipt schema', () => {
  it('requires marker, settled hash, test flag, and signature fields', () => {
    for (const field of ['attribution_ref', 'tx_hash', 'settled_at', 'test', 'key_id', 'signature']) {
      expect(SIGNED_RECEIPT_SCHEMA.required).toContain(field);
    }
    expect(SIGNED_RECEIPT_SCHEMA.properties.signature_algorithm.const).toBe('Ed25519');
    expect(SIGNED_RECEIPT_SCHEMA.additionalProperties).toBe(false);
  });
});
