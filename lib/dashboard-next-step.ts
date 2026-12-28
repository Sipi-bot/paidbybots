/**
 * One next step for a claimed (or not yet claimed) seller host.
 * Pure function over recorded dashboard data only: no invented paid calls,
 * revenue or traffic. Priority: finish claim, fix failing probe, fix price
 * drift, record/alert on verified paid call, then Watch after proof.
 */
export type DashboardNextStepState =
  | 'abandoned-claim'
  | 'failing-probe'
  | 'price-drift'
  | 'verified-paid-call'
  | 'claim-complete';

export type DashboardNextStep = {
  state: DashboardNextStepState;
  title: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
};

export type DashboardNextStepInput = {
  host: string | null;
  claimedCount: number;
  verifiedCount: number;
  priceDriftCount: number;
  /** Recorded settled paid calls only. Zero until a tx hash is recorded. */
  verifiedPaidCalls: number;
};

export function dashboardNextStep(input: DashboardNextStepInput): DashboardNextStep {
  if (!input.host || input.claimedCount === 0) {
    return {
      state: 'abandoned-claim',
      title: 'Your next step: resume and finish the free claim',
      body: 'Claiming is free and unlocks this dashboard for your host: discovery counts, probe history and price drift from recorded data only. Unclaimed listings do not get per-listing stats here.',
      ctaLabel: 'Resume the free claim',
      ctaHref: '/claim',
    };
  }
  if (input.verifiedCount < input.claimedCount) {
    const failing = input.claimedCount - input.verifiedCount;
    return {
      state: 'failing-probe',
      title: 'Your next step: fix the failing probe first',
      body: `${failing} of ${input.claimedCount} claimed listings are not verified 402 right now. A buyer agent that cannot read a valid 402 challenge cannot pay, whatever the listing says. Start with a free readiness sample. If it verifies a material gap, the Seller Fix Sprint is $149, credited toward the $750 audit within 14 days. No material gap, no charge. Price before any tax that may apply.`,
      ctaLabel: 'Reply SELLER, free readiness sample',
      ctaHref: 'https://sipiteno.com/three-doors#seller',
    };
  }
  if (input.priceDriftCount > 0) {
    return {
      state: 'price-drift',
      title: 'Your next step: align the listed price with the live wall',
      body: `${input.priceDriftCount} claimed listing${input.priceDriftCount === 1 ? '' : 's'} show price drift between the listing and recorded probes. Agents compare the listed price with the 402 challenge and walk away from a mismatch. That is a verified gap. The Seller Fix Sprint is $149, credited toward the $750 audit within 14 days, and we re-probe after the fix. No material gap, no charge. Price before any tax that may apply. Fix this before spending on promotion.`,
      ctaLabel: 'Seller Fix Sprint $149, credited toward the $750 audit',
      ctaHref: 'https://buy.stripe.com/8x2dR8cFdeZOeMS2fC0x22c',
    };
  }
  if (input.verifiedPaidCalls > 0) {
    return {
      state: 'verified-paid-call',
      title: 'Your next step: get alerted on the next verified paid call',
      body: 'A settled transaction hash is recorded for this host. Watch at $29/month alerts you on first and repeat verified paid calls with transaction hash, gate drops, link loss, price drift, failing probes and unanswered questions, plus a monthly proof report with transaction hashes or an honest zero. Price before any tax that may apply.',
      ctaLabel: 'Start Watch $29/month',
      ctaHref: 'https://buy.stripe.com/9B6cN47kT18YfQW9I40x226',
    };
  }
  return {
    state: 'claim-complete',
    title: 'Your next step: free readiness sample',
    body: 'Claim complete and every claimed listing on this page is verified 402 with no price drift flag. Paid calls stay zero here until a settled transaction hash is recorded. Get a free readiness sample first. Watch at $29/month comes after proof, not before it.',
    ctaLabel: 'Reply SELLER, free readiness sample',
    ctaHref: 'https://sipiteno.com/three-doors#seller',
  };
}
