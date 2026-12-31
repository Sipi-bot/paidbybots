/**
 * Stripe Payment Links for the paid directory options.
 * Override with NEXT_PUBLIC_STRIPE_LINK_* when a link is rotated.
 * These URLs are public checkout pages, not secrets.
 */

export const DEFAULT_STRIPE_LINK_FASTTRACK = 'https://buy.stripe.com/cNibJ0bB97xm9sybQc0x21T';
export const DEFAULT_STRIPE_LINK_BOOST = 'https://buy.stripe.com/7sY00i34D5pe206dYk0x22h';
export const DEFAULT_STRIPE_LINK_DATASET = 'https://buy.stripe.com/5kQaEWax5aJyawCcUg0x21V';
export const DEFAULT_STRIPE_LINK_WATCH = 'https://buy.stripe.com/9B6cN47kT18YfQW9I40x226';
export const DEFAULT_STRIPE_LINK_FIX_SPRINT = 'https://buy.stripe.com/8x2dR8cFdeZOeMS2fC0x22c';

export type StripeLinks = {
  fastTrack: string;
  launchBoost: string;
  dataset: string;
  watch: string;
  fixSprint: string;
  fixIt: string | null;
  sponsor: string | null;
  tape: string | null;
};

function publicLink(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

function optionalPublicLink(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function stripeLinks(): StripeLinks {
  return {
    fastTrack: publicLink(process.env.NEXT_PUBLIC_STRIPE_LINK_FASTTRACK, DEFAULT_STRIPE_LINK_FASTTRACK),
    launchBoost: publicLink(process.env.NEXT_PUBLIC_STRIPE_LINK_BOOST, DEFAULT_STRIPE_LINK_BOOST),
    dataset: publicLink(process.env.NEXT_PUBLIC_STRIPE_LINK_DATASET, DEFAULT_STRIPE_LINK_DATASET),
    watch: publicLink(process.env.NEXT_PUBLIC_STRIPE_LINK_WATCH, DEFAULT_STRIPE_LINK_WATCH),
    fixSprint: publicLink(process.env.NEXT_PUBLIC_STRIPE_LINK_FIX_SPRINT, DEFAULT_STRIPE_LINK_FIX_SPRINT),
    fixIt: optionalPublicLink(process.env.NEXT_PUBLIC_STRIPE_LINK_FIXIT),
    sponsor: optionalPublicLink(process.env.NEXT_PUBLIC_STRIPE_LINK_SPONSOR),
    tape: optionalPublicLink(process.env.NEXT_PUBLIC_STRIPE_LINK_TAPE),
  };
}
