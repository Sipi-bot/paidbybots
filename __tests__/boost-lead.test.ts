import { validateBoostLead, BOOST_LEAD_NO_DOMAIN } from '@/lib/boost-lead';

describe('validateBoostLead', () => {
  it('requires consent', () => {
    const result = validateBoostLead({ email: 'seller@example.com', consent: false });
    expect(result.ok).toBe(false);
  });

  it('rejects a bad email', () => {
    const result = validateBoostLead({ email: 'nope', consent: true });
    expect(result.ok).toBe(false);
  });

  it('stores a normalized email and domain', () => {
    const result = validateBoostLead({
      email: ' Seller@Example.com ',
      domain: 'https://API.Example.com/v1',
      consent: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.email).toBe('seller@example.com');
      expect(result.value.domain).toBe('api.example.com');
      expect(result.value.sourcePage).toBe('/boost');
    }
  });

  it('allows a missing domain', () => {
    const result = validateBoostLead({ email: 'seller@example.com', consent: true });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.domain).toBe(BOOST_LEAD_NO_DOMAIN);
  });
});
