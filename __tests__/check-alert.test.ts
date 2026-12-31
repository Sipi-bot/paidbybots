import { validateCheckAlert, CHECK_ALERT_SOURCE_PAGE } from '@/lib/check-alert';

describe('validateCheckAlert', () => {
  it('stores a normalised email, the checked host and the /check source', () => {
    const result = validateCheckAlert({
      email: '  Seller@Example.COM ',
      url: 'https://API.Example.com/paid/resource?x=1',
      consent: true,
    });
    expect(result).toEqual({
      ok: true,
      value: {
        email: 'seller@example.com',
        domain: 'api.example.com',
        consent: true,
        sourcePage: CHECK_ALERT_SOURCE_PAGE,
      },
    });
  });

  it('requires consent', () => {
    const result = validateCheckAlert({ email: 'seller@example.com', url: 'https://api.example.com', consent: false });
    expect(result.ok).toBe(false);
  });

  it('rejects an invalid email', () => {
    const result = validateCheckAlert({ email: 'not-an-email', consent: true });
    expect(result.ok).toBe(false);
  });

  it('falls back when the checked URL is missing or not a URL', () => {
    const result = validateCheckAlert({ email: 'seller@example.com', url: 'nonsense', consent: true });
    expect(result.ok && result.value.domain).toBe('not-provided');
  });
});
