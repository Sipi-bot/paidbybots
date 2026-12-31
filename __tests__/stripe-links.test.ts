import { DATASET_FIELDS, DATASET_PROVENANCE } from '@/lib/dataset';
import {
  DEFAULT_STRIPE_LINK_BOOST,
  DEFAULT_STRIPE_LINK_DATASET,
  DEFAULT_STRIPE_LINK_FASTTRACK,
  stripeLinks,
} from '@/lib/stripe-links';

describe('stripe payment links', () => {
  const previous = {
    fastTrack: process.env.NEXT_PUBLIC_STRIPE_LINK_FASTTRACK,
    boost: process.env.NEXT_PUBLIC_STRIPE_LINK_BOOST,
    dataset: process.env.NEXT_PUBLIC_STRIPE_LINK_DATASET,
    fixIt: process.env.NEXT_PUBLIC_STRIPE_LINK_FIXIT,
    sponsor: process.env.NEXT_PUBLIC_STRIPE_LINK_SPONSOR,
    tape: process.env.NEXT_PUBLIC_STRIPE_LINK_TAPE,
  };

  afterEach(() => {
    restore('NEXT_PUBLIC_STRIPE_LINK_FASTTRACK', previous.fastTrack);
    restore('NEXT_PUBLIC_STRIPE_LINK_BOOST', previous.boost);
    restore('NEXT_PUBLIC_STRIPE_LINK_DATASET', previous.dataset);
    restore('NEXT_PUBLIC_STRIPE_LINK_FIXIT', previous.fixIt);
    restore('NEXT_PUBLIC_STRIPE_LINK_SPONSOR', previous.sponsor);
    restore('NEXT_PUBLIC_STRIPE_LINK_TAPE', previous.tape);
  });

  it('uses the published Stripe Payment Links when env vars are unset', () => {
    delete process.env.NEXT_PUBLIC_STRIPE_LINK_FASTTRACK;
    delete process.env.NEXT_PUBLIC_STRIPE_LINK_BOOST;
    delete process.env.NEXT_PUBLIC_STRIPE_LINK_DATASET;
    delete process.env.NEXT_PUBLIC_STRIPE_LINK_FIXIT;
    delete process.env.NEXT_PUBLIC_STRIPE_LINK_SPONSOR;
    delete process.env.NEXT_PUBLIC_STRIPE_LINK_TAPE;
    expect(stripeLinks()).toEqual({
      fastTrack: DEFAULT_STRIPE_LINK_FASTTRACK,
      launchBoost: DEFAULT_STRIPE_LINK_BOOST,
      dataset: DEFAULT_STRIPE_LINK_DATASET,
      fixIt: null,
      sponsor: null,
      tape: null,
    });
    expect(DEFAULT_STRIPE_LINK_FASTTRACK).toBe('https://buy.stripe.com/cNibJ0bB97xm9sybQc0x21T');
    expect(DEFAULT_STRIPE_LINK_BOOST).toBe('https://buy.stripe.com/7sY00i34D5pe206dYk0x22h');
    expect(DEFAULT_STRIPE_LINK_DATASET).toBe('https://buy.stripe.com/5kQaEWax5aJyawCcUg0x21V');
  });

  it('lets env vars override the default checkout URLs', () => {
    process.env.NEXT_PUBLIC_STRIPE_LINK_FASTTRACK = 'https://buy.stripe.com/fast-override';
    process.env.NEXT_PUBLIC_STRIPE_LINK_BOOST = 'https://buy.stripe.com/boost-override';
    process.env.NEXT_PUBLIC_STRIPE_LINK_DATASET = 'https://buy.stripe.com/dataset-override';
    process.env.NEXT_PUBLIC_STRIPE_LINK_FIXIT = 'https://buy.stripe.com/fixit-override';
    process.env.NEXT_PUBLIC_STRIPE_LINK_SPONSOR = 'https://buy.stripe.com/sponsor-override';
    process.env.NEXT_PUBLIC_STRIPE_LINK_TAPE = 'https://buy.stripe.com/tape-override';
    expect(stripeLinks()).toEqual({
      fastTrack: 'https://buy.stripe.com/fast-override',
      launchBoost: 'https://buy.stripe.com/boost-override',
      dataset: 'https://buy.stripe.com/dataset-override',
      fixIt: 'https://buy.stripe.com/fixit-override',
      sponsor: 'https://buy.stripe.com/sponsor-override',
      tape: 'https://buy.stripe.com/tape-override',
    });
  });
});

describe('dataset description', () => {
  it('lists factual fields and seller-published provenance', () => {
    expect(DATASET_FIELDS.map((field) => field.name)).toEqual(
      expect.arrayContaining(['endpoint_url', 'price_atomic', 'pay_to', 'verified_402', 'last_checked'])
    );
    expect(DATASET_PROVENANCE).toMatch(/Seller-published manifests only/);
  });
});

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
