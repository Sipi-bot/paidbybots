import { explainCheck } from '@/lib/check-report';
import {
  createFastTrackHandler,
  decodePaymentPayload,
  encodePaymentRequired,
  fastTrackChallenge,
  discoveryPageWindow,
  fastTrackDiscoveryItem,
  fastTrackMatchesQuery,
  fastTrackRequirements,
  fastTrackWellKnownResource,
  type FastTrackDeps,
  type ListingInsert,
} from '@/lib/fast-track';
import type { ProbeResult } from '@/lib/x402-probe';

const PAY_TO = '0xe30f9cf88d8aa89b7265685318a7ab085d8e4b85';

function request(body: unknown, signature?: string) {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (signature) headers.set('payment-signature', signature);
  return new Request('https://paidbybots.com/api/submit/fast-track', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function validProbe(): ProbeResult {
  return {
    success: true,
    status: 'valid',
    message: 'Valid x402 v2 endpoint (POST)',
    x402Version: 'v2',
    paymentRequirements: {
      price: '0.01',
      priceAtomic: '10000',
      asset: 'USDC',
      network: 'eip155:8453',
      payTo: '0x1111111111111111111111111111111111111111',
    },
  };
}

function deps(overrides: Partial<FastTrackDeps> = {}): FastTrackDeps & { created: ListingInsert[]; outcomes: string[] } {
  const created: ListingInsert[] = [];
  const outcomes: string[] = [];
  return {
    created,
    outcomes,
    findListing: async () => null,
    createListing: async (data) => {
      created.push(data);
      return { id: 'lst_1', endpointUrl: data.endpointUrl, verified402: true, sponsored: false };
    },
    updateListing: async () => {
      throw new Error('updateListing was not expected');
    },
    probe: async () => validProbe(),
    settle: async () => ({ success: true, errorReason: null, transaction: '0xabc', network: 'eip155:8453' }),
    record: async (outcome) => {
      outcomes.push(outcome);
    },
    now: () => new Date('2026-12-10T00:00:00.000Z'),
    resourceUrl: 'https://paidbybots.com/api/submit/fast-track',
    ...overrides,
  };
}

describe('fast-track challenge', () => {
  it('returns an unpaid 402 with Base USDC terms for the Sipiteno payTo', async () => {
    const handler = createFastTrackHandler(deps());
    const response = await handler(request({ endpointUrl: 'https://api.example.com/data' }));
    expect(response.status).toBe(402);
    const header = response.headers.get('payment-required');
    expect(header).toEqual(expect.any(String));
    const decoded = JSON.parse(Buffer.from(header || '', 'base64').toString('utf8'));
    const accept = decoded.accepts[0];
    expect(decoded.x402Version).toBe(2);
    expect(accept.scheme).toBe('exact');
    expect(accept.network).toBe('eip155:8453');
    expect(accept.amount).toBe('250000');
    expect(accept.asset.toLowerCase()).toBe('0x833589fcd6edb6e08f4c7c32d4f71b54bda02913');
    expect(accept.payTo.toLowerCase()).toBe(PAY_TO);
    expect(accept.extra.paymentFlow).toBe('upfront');
    expect(accept.extra.name).toBe('USD Coin');
    const body = await response.json();
    expect(body.accepts[0].amount).toBe('250000');
    expect(body.resource.description).toMatch(/immediate probe/i);
    expect(body.resource.description).toMatch(/full \/check diagnosis report/i);
    expect(body.resource.description).toMatch(/not refunded/i);
    expect(JSON.stringify(body)).not.toMatch(/0x[a-fA-F0-9]{64}/);
  });

  it('encodes the same challenge the header carries', () => {
    const challenge = fastTrackChallenge('https://paidbybots.com/api/submit/fast-track');
    const decoded = decodePaymentPayload(encodePaymentRequired(challenge));
    expect(decoded).toEqual(challenge);
    expect(fastTrackRequirements().amount).toBe('250000');
  });

  it('lists the route for well-known and discovery', () => {
    const known = fastTrackWellKnownResource('https://paidbybots.com');
    expect(known.url).toBe('https://paidbybots.com/api/submit/fast-track');
    expect(known.method).toBe('POST');
    expect(known.price).toBe('0.25');
    expect(known.payTo.toLowerCase()).toBe(PAY_TO);
    const item = fastTrackDiscoveryItem('https://paidbybots.com');
    expect(item.type).toBe('post');
    expect(item.x402Version).toBe(2);
    expect(item.operator_type).toBe('first_party');
    expect(item.paid_mcp).toBe(false);
    expect(item.accepts[0].amount).toBe('250000');
    expect(item.quality.verified_402).toBe(true);
    expect(discoveryPageWindow(2, 0, true)).toEqual({ limit: 2, offset: 0, dbLimit: 1, dbOffset: 0, includeFastTrack: true, totalDelta: 1 });
    expect(discoveryPageWindow(2, 2, true)).toEqual({ limit: 2, offset: 2, dbLimit: 2, dbOffset: 1, includeFastTrack: false, totalDelta: 1 });
    expect(discoveryPageWindow(2, 27904, true).dbOffset).toBe(27903);
    expect(fastTrackMatchesQuery('fast')).toBe(true);
    expect(fastTrackMatchesQuery('ab')).toBe(false);
  });
});

describe('fast-track settlement', () => {
  it('rejects a bad URL before asking for payment', async () => {
    const store = deps();
    const response = await createFastTrackHandler(store)(request({ endpointUrl: 'not a url' }));
    expect(response.status).toBe(400);
    expect(store.outcomes).toEqual([]);
  });

  it('does not settle when the endpoint is already listed', async () => {
    let settled = false;
    const store = deps({
      findListing: async () => ({ id: 'existing', verified402: true }),
      settle: async () => {
        settled = true;
        return { success: true, errorReason: null, transaction: '', network: 'eip155:8453' };
      },
    });
    const response = await createFastTrackHandler(store)(
      request({ endpointUrl: 'https://api.example.com/data' }, Buffer.from('{}').toString('base64'))
    );
    expect(response.status).toBe(409);
    expect(settled).toBe(false);
    expect(store.outcomes).toEqual([]);
  });

  it('probes and publishes after settlement without a ranking flag', async () => {
    const store = deps();
    const signature = Buffer.from(JSON.stringify({ x402Version: 2, payload: { signature: '0x1' } })).toString('base64');
    const response = await createFastTrackHandler(store)(
      request({ endpointUrl: 'https://api.example.com/data', name: 'Weather', sellerContact: 'person@example.com' }, signature)
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.listed).toBe(true);
    expect(body.listing.sponsored).toBe(false);
    expect(store.created[0]?.sponsored).toBe(false);
    expect(store.created[0]?.operatorType).toBe('third_party');
    expect(store.created[0]?.verified402).toBe(true);
    expect(store.created[0]?.checkReport.diagnosis).toBe('Valid x402 v2 endpoint (POST)');
    expect(store.created[0]?.checkReport.probe.status).toBe('valid');
    expect(store.created[0]?.checkReport.paid).toBe(false);
    expect(store.created[0]?.checkMessage).toBe(store.created[0]?.checkReport.diagnosis);
    expect(JSON.stringify(store.created[0])).not.toContain('person@example.com');
    expect(store.outcomes).toEqual(['listed']);
    expect(response.headers.get('payment-response')).toEqual(expect.any(String));
  });

  it('probes a queued row immediately and saves the check report on that listing', async () => {
    const updated: Array<{ id: string; verified402: boolean; checkStatus: string; hasWellKnownX402: boolean }> = [];
    const store = deps({
      findListing: async () => ({ id: 'queued', verified402: false }),
      updateListing: async (id, data) => {
        updated.push({
          id,
          verified402: data.verified402,
          checkStatus: data.checkStatus,
          hasWellKnownX402: data.hasWellKnownX402,
        });
        return { id, endpointUrl: 'https://api.example.com/data', verified402: data.verified402, sponsored: false };
      },
      discover: async () => ({ wellKnownX402: true, openapi: false, apiCatalog: true }),
    });
    const signature = Buffer.from(JSON.stringify({ x402Version: 2 })).toString('base64');
    const response = await createFastTrackHandler(store)(
      request({ endpointUrl: 'https://api.example.com/data' }, signature)
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.listed).toBe(true);
    expect(store.created).toEqual([]);
    expect(updated).toEqual([{ id: 'queued', verified402: true, checkStatus: 'valid', hasWellKnownX402: true }]);
    expect(body.listing.id).toBe('queued');
  });

  it('returns the check diagnosis and records a rejection when the probe fails', async () => {
    const failed: ProbeResult = {
      success: false,
      status: 'invalid',
      message: 'Expected HTTP 402, got 200 (tried GET and POST)',
      failureClass: 'no_402',
    };
    const store = deps({ probe: async () => failed });
    const signature = Buffer.from(JSON.stringify({ x402Version: 2 })).toString('base64');
    const response = await createFastTrackHandler(store)(
      request({ endpointUrl: 'https://api.example.com/data' }, signature)
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.paid).toBe(true);
    expect(body.listed).toBe(false);
    expect(body.refunded).toBe(false);
    expect(body.diagnosis).toBe(explainCheck(failed));
    expect(store.created).toEqual([]);
    expect(store.outcomes).toEqual(['rejected']);
    expect(JSON.stringify(body)).not.toMatch(/payer/i);
  });

  it('does not record a payment when settlement fails', async () => {
    const store = deps({
      settle: async () => ({ success: false, errorReason: 'insufficient_funds', transaction: '', network: 'eip155:8453' }),
    });
    const signature = Buffer.from(JSON.stringify({ x402Version: 2 })).toString('base64');
    const response = await createFastTrackHandler(store)(
      request({ endpointUrl: 'https://api.example.com/data' }, signature)
    );
    expect(response.status).toBe(402);
    expect(store.created).toEqual([]);
    expect(store.outcomes).toEqual([]);
    const body = await response.json();
    expect(body.error).toBe('insufficient_funds');
  });
});
