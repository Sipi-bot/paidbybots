import { dashboardNextStep } from '@/lib/dashboard-next-step';

describe('dashboardNextStep', () => {
  it('abandoned claim: no host or no claimed listings points to free claim', () => {
    expect(dashboardNextStep({ host: null, claimedCount: 0, verifiedCount: 0, priceDriftCount: 0, verifiedPaidCalls: 0 }).state).toBe('abandoned-claim');
    const step = dashboardNextStep({ host: 'api.example.com', claimedCount: 0, verifiedCount: 0, priceDriftCount: 0, verifiedPaidCalls: 0 });
    expect(step.state).toBe('abandoned-claim');
    expect(step.ctaHref).toBe('/claim');
  });

  it('failing probe outranks price drift and paid calls', () => {
    const step = dashboardNextStep({ host: 'api.example.com', claimedCount: 3, verifiedCount: 2, priceDriftCount: 1, verifiedPaidCalls: 1 });
    expect(step.state).toBe('failing-probe');
    expect(step.body).toContain('1 of 3');
    expect(step.ctaHref).toContain('sipiteno.com/three-doors');
  });

  it('price drift is next when all probes verify', () => {
    const step = dashboardNextStep({ host: 'api.example.com', claimedCount: 2, verifiedCount: 2, priceDriftCount: 1, verifiedPaidCalls: 0 });
    expect(step.state).toBe('price-drift');
    expect(step.ctaHref).toBe('https://buy.stripe.com/8x2dR8cFdeZOeMS2fC0x22c');
    expect(step.body).toContain('No material gap, no charge');
  });

  it('verified paid call only when a settled count is recorded', () => {
    const step = dashboardNextStep({ host: 'api.example.com', claimedCount: 1, verifiedCount: 1, priceDriftCount: 0, verifiedPaidCalls: 1 });
    expect(step.state).toBe('verified-paid-call');
    expect(step.ctaHref).toBe('https://buy.stripe.com/9B6cN47kT18YfQW9I40x226');
  });

  it('claim complete and healthy points to free readiness sample, paid calls stay zero until tx hash', () => {
    const step = dashboardNextStep({ host: 'api.example.com', claimedCount: 1, verifiedCount: 1, priceDriftCount: 0, verifiedPaidCalls: 0 });
    expect(step.state).toBe('claim-complete');
    expect(step.body).toContain('zero');
    expect(step.body).toContain('settled transaction hash');
    expect(step.ctaHref).toContain('sipiteno.com/three-doors');
  });
});
