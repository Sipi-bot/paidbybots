import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { distributionBlastCheckout } from '@/lib/distribution-blast';
import { DistributionBlast } from '@/components/DistributionBlast';

const key = 'NEXT_PUBLIC_STRIPE_LINK_DISTRIBUTION_BLAST';
const previous = process.env[key];

afterEach(() => {
  if (previous === undefined) delete process.env[key];
  else process.env[key] = previous;
});

describe('Distribution Blast checkout', () => {
  it('stays disabled without a valid Stripe Payment Link', () => {
    for (const value of [
      '',
      '   ',
      '<STRIPE_PAYMENT_LINK>',
      'javascript:alert(1)',
      'http://buy.stripe.com/abc',
      'https://buy.stripe.com.example.com/abc',
      'https://user@buy.stripe.com/abc',
      'https://buy.stripe.com/',
    ]) {
      expect(distributionBlastCheckout(value)).toBeNull();
    }
  });

  it('shows no payment link when the environment variable is unset', () => {
    delete process.env[key];
    const html = renderToStaticMarkup(createElement(DistributionBlast));
    expect(html).toContain('Checkout for Distribution Blast is not open yet.');
    expect(html).not.toContain('buy.stripe.com');
  });

  it('uses only the configured Distribution Blast link', () => {
    process.env[key] = 'https://buy.stripe.com/test_example123';
    const html = renderToStaticMarkup(createElement(DistributionBlast));
    expect(html).not.toContain('https://buy.stripe.com/test_example123');
    expect(html).toContain('action="/api/distribution-blast/checkout"');
    expect(html).toContain('Continue to Stripe, $99');
  });
});
