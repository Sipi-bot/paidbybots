import { bazaarAccepts, bazaarListingFields } from '@/lib/bazaar-listing';

const paid = {
  endpointUrl: 'https://api.example/paid',
  method: 'GET',
  description: 'Paid',
  x402Version: 'v2',
  scheme: 'exact',
  network: 'eip155:8453',
  priceAtomic: '10000',
  asset: 'USDC',
  payTo: '0x1111111111111111111111111111111111111111',
  listingKind: 'x402',
  checkStatus: 'valid',
  verified402: true,
};

const free = {
  ...paid,
  endpointUrl: 'https://api.example/free',
  listingKind: 'api_free',
  checkStatus: 'live_free',
  verified402: false,
  priceAtomic: null,
  asset: null,
  payTo: null,
  network: null,
};

describe('bazaar listing fields', () => {
  it('keeps payable accepts on verified x402 rows', () => {
    expect(bazaarAccepts(paid)).toEqual([
      {
        scheme: 'exact',
        network: 'eip155:8453',
        amount: '10000',
        asset: 'USDC',
        payTo: '0x1111111111111111111111111111111111111111',
      },
    ]);
    expect(bazaarListingFields(paid).payable).toBe(true);
    expect(bazaarListingFields(paid).paid_mcp).toBe(false);
  });

  it('marks verified MCP JSON-RPC listings as paid MCP', () => {
    expect(bazaarListingFields({ ...paid, method: 'mcp-jsonrpc' }).paid_mcp).toBe(true);
  });

  it('does not mark Kaspa rows as Bazaar-payable', () => {
    const kaspa = {
      ...paid,
      endpointUrl: 'https://gw.kasgate.app/p/kas-price',
      network: 'kaspa:mainnet',
      asset: 'KAS',
      priceAtomic: '60000000',
      payTo: 'kaspa:pzef8e0msgwqg9ez225j3mrk33zwvmqs2gndugwhqwmk9p465je8ggjzpj9u5',
    };
    expect(bazaarAccepts(kaspa)).toEqual([]);
    expect(bazaarListingFields(kaspa)).toMatchObject({
      accepts: [],
      payable: false,
    });
  });

  it('excludes free rows from payable accepts', () => {
    expect(bazaarAccepts(free)).toEqual([]);
    expect(bazaarListingFields(free)).toMatchObject({
      accepts: [],
      listing_kind: 'api_free',
      payable: false,
    });
  });
});
