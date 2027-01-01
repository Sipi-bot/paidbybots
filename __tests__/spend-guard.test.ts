import { decideGuard, normalizeRoute } from '@/app/api/spend-guard/route';

const VALID = 'https://api.example.com/v1/paid';

const goodListing = {
  endpointUrl: VALID,
  verified402: true,
  checkStatus: 'valid',
  priceUsd: '0.01',
  network: 'eip155:8453',
  payTo: '0x' + 'b'.repeat(40),
};

describe('spend guard', () => {
  it('normalizes routes to origin+path', () => {
    expect(normalizeRoute('https://api.example.com/v1/paid?x=1')).toBe(VALID);
    expect(normalizeRoute('ftp://x')).toBeNull();
    expect(normalizeRoute('nope')).toBeNull();
  });

  it('allows a verified listed route inside budget', () => {
    const verdict = decideGuard({ route: VALID }, goodListing, 0.05);
    expect(verdict.verdict).toBe('allow');
    expect(verdict.reasons).toEqual([]);
    expect(verdict.priceUsd).toBe('0.01');
    expect(verdict.advice.length).toBeGreaterThan(1);
  });

  it('blocks over budget with the price reason', () => {
    const verdict = decideGuard({ route: VALID }, goodListing, 0.005);
    expect(verdict.verdict).toBe('block');
    expect(verdict.reasons[0]).toContain('exceeds budget');
  });

  it('blocks unverified listings', () => {
    const verdict = decideGuard(
      { route: VALID },
      { ...goodListing, verified402: false, checkStatus: 'stale' },
      null
    );
    expect(verdict.verdict).toBe('block');
    expect(verdict.reasons.join(' ')).toContain('not currently verified 402');
  });

  it('blocks held listings regardless of the check row', () => {
    const verdict = decideGuard(
      { route: VALID },
      { ...goodListing, checkStatus: 'held: payTo_forwards_funds' },
      null
    );
    expect(verdict.verdict).toBe('block');
    expect(verdict.held).toBe(true);
    expect(verdict.reasons.join(' ')).toContain('held by the catalog operator');
  });

  it('blocks routes absent from the catalog', () => {
    const verdict = decideGuard({ route: 'https://unknown.example.com/api' }, null, null);
    expect(verdict.verdict).toBe('block');
    expect(verdict.listed).toBe(false);
    expect(verdict.reasons[0]).toContain('not listed');
  });

  it('blocks invalid route input before anything else', () => {
    const verdict = decideGuard({ route: 'junk' }, goodListing, null);
    expect(verdict.verdict).toBe('block');
    expect(verdict.route).toBeNull();
  });

  it('treats a null price as not exceeding the budget', () => {
    const verdict = decideGuard(
      { route: VALID, budgetUsd: 0 },
      { ...goodListing, priceUsd: null },
      0
    );
    expect(verdict.verdict).toBe('allow');
  });
});
