import { isTestReferral } from '@/lib/revshare/attribution';
import { monthlyReportToCsv } from '@/lib/revshare/monthly';

describe('referral test flag', () => {
  const headers = (values: Record<string, string>) => ({
    get: (name: string) => values[name.toLowerCase()] ?? null,
  });

  it('marks pbb_test=1 as a test', () => {
    expect(isTestReferral({ search: new URLSearchParams('pbb_test=1'), headers: headers({}) })).toBe(true);
  });

  it('marks the test header as a test', () => {
    expect(isTestReferral({ headers: headers({ 'x-paidbybots-test': '1' }) })).toBe(true);
  });

  it('marks a test campaign marker as a test', () => {
    expect(
      isTestReferral({
        headers: headers({ 'x-paidbybots-ref': 'pbb_kristo_test_0123456789abcdef0123456789abcdef' }),
      })
    ).toBe(true);
  });

  it('does not mark a normal referral marker as a test', () => {
    expect(
      isTestReferral({
        headers: headers({ 'x-paidbybots-ref': 'pbb_kristo_referral_0123456789abcdef0123456789abcdef' }),
      })
    ).toBe(false);
  });
});

describe('monthly csv', () => {
  it('labels measurement-only sellers with zero due', () => {
    const csv = monthlyReportToCsv({
      month: '2026-12',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      sellers: [
        {
          partner: 'm-abc',
          name: 'Example',
          billable: false,
          clicks: 2,
          proxyCalls: 1,
          testEvents: 1,
          attributedCalls: 0,
          grossUsd: '0',
          shareUsd: '0',
          amountDueUsd: '0',
          evidence: 'no_attributed_settlement',
          statementUrl: null,
          note: '',
        },
      ],
      totals: { sellers: 1, clicks: 2, proxyCalls: 1, testEvents: 1, attributedCalls: 0, amountDueUsd: '0' },
      labels: { exact: '', notProven: '' },
    });
    expect(csv).toContain('amount_due_usdc');
    expect(csv).toContain('m-abc');
    expect(csv.split('\n')[1]).toContain(',false,');
  });
});
