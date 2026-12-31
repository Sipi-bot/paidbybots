import { prisma } from '@/lib/db';
import { generatePartnerStatement } from '@/lib/revshare/generate';
import type { PartnerRecord } from '@/lib/revshare/partners';
import { ensureStatementToken } from '@/lib/revshare/measurement';
import { siteOrigin } from '@/lib/discovery-docs';

export type MonthlySellerRow = {
  partner: string;
  name: string;
  billable: boolean;
  clicks: number;
  proxyCalls: number;
  testEvents: number;
  attributedCalls: number;
  grossUsd: string;
  shareUsd: string;
  amountDueUsd: string;
  evidence: 'exact_settled_hash' | 'no_attributed_settlement';
  statementUrl: string | null;
  note: string;
};

function monthBounds(month: string): { from: string; to: string; start: Date; end: Date } {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('month must be YYYY-MM');
  const [y, m] = month.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
    start,
    end,
  };
}

export function currentUtcMonth(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}

export async function buildMonthlyRevshareReport(month: string, origin = siteOrigin()) {
  const bounds = monthBounds(month);
  const partners = await prisma.revsharePartner.findMany({
    where: { enabled: true },
    orderBy: { slug: 'asc' },
  });

  const hits = await prisma.referralHit.groupBy({
    by: ['partnerId', 'kind', 'isTest'],
    where: { createdAt: { gte: bounds.start, lte: bounds.end } },
    _count: { _all: true },
  });

  const counts = new Map<string, { clicks: number; proxyCalls: number; testEvents: number }>();
  for (const row of hits) {
    const current = counts.get(row.partnerId) ?? { clicks: 0, proxyCalls: 0, testEvents: 0 };
    const n = row._count._all;
    if (row.isTest) current.testEvents += n;
    else if (row.kind === 'click') current.clicks += n;
    else current.proxyCalls += n;
    counts.set(row.partnerId, current);
  }

  const sellers: MonthlySellerRow[] = [];
  for (const partner of partners) {
    const c = counts.get(partner.id) ?? { clicks: 0, proxyCalls: 0, testEvents: 0 };
    const billable = partner.billable !== false;
    let attributedCalls = 0;
    let grossUsd = '0';
    let shareUsd = '0';
    let chainError: string | null = null;
    if (partner.payTo && (c.proxyCalls > 0 || billable)) {
      try {
        const statement = await generatePartnerStatement({
          partner: partner as PartnerRecord,
          fromDay: bounds.from,
          toDay: bounds.to,
        });
        attributedCalls = statement.attributedCallCount;
        grossUsd = statement.grossUsd;
        shareUsd = statement.shareUsd;
      } catch (error) {
        chainError = error instanceof Error ? error.message : 'chain read failed';
      }
    }
    const token = await ensureStatementToken(partner.id, partner.statementToken);
    const amountDueUsd = billable ? shareUsd : '0';
    sellers.push({
      partner: partner.slug,
      name: partner.name,
      billable,
      clicks: c.clicks,
      proxyCalls: c.proxyCalls,
      testEvents: c.testEvents,
      attributedCalls,
      grossUsd,
      shareUsd,
      amountDueUsd,
      evidence: attributedCalls > 0 ? 'exact_settled_hash' : 'no_attributed_settlement',
      statementUrl: `${origin}/revshare/statement/${token}`,
      note: [
        billable
          ? 'Billable only under written revshare terms.'
          : 'Measurement only: no written revshare agreement, so 15% due is 0.',
        'Attributed calls are Base USDC transfers from a wallet first seen on our referral proxy or MCP call_service, inside the attribution window, excluding seller, operator, verifier, probe and test wallets.',
        'Clicks are not paid calls. Direct calls to the seller URL cannot be attributed. A later direct payment by a wallet that once paid through us is counted, which is probabilistic if that wallet also buys directly.',
        chainError ? `Chain read failed: ${chainError}` : '',
      ]
        .filter(Boolean)
        .join(' '),
    });
  }

  return {
    month,
    periodStart: bounds.from,
    periodEnd: bounds.to,
    sellers,
    totals: {
      sellers: sellers.length,
      clicks: sellers.reduce((s, r) => s + r.clicks, 0),
      proxyCalls: sellers.reduce((s, r) => s + r.proxyCalls, 0),
      testEvents: sellers.reduce((s, r) => s + r.testEvents, 0),
      attributedCalls: sellers.reduce((s, r) => s + r.attributedCalls, 0),
      amountDueUsd: sellers
        .reduce((s, r) => s + Number(r.amountDueUsd || 0), 0)
        .toFixed(6)
        .replace(/\.?0+$/, '') || '0',
    },
    labels: {
      exact:
        'grossUsd and attributedCalls come from settled Base USDC transfer hashes matched to a payer wallet observed on a PaidByBots referral proxy or MCP call.',
      notProven:
        'Browser clicks, unpaid challenges, and calls sent straight to the seller are not proven PaidByBots-originated paid calls. Test events are excluded from revenue.',
    },
  };
}

export function monthlyReportToCsv(report: Awaited<ReturnType<typeof buildMonthlyRevshareReport>>): string {
  const header = [
    'partner',
    'name',
    'billable',
    'clicks',
    'proxy_calls',
    'test_events',
    'attributed_calls',
    'gross_usdc',
    'share_usdc',
    'amount_due_usdc',
    'evidence',
  ];
  const lines = [header.join(',')];
  for (const row of report.sellers) {
    lines.push(
      [
        row.partner,
        JSON.stringify(row.name),
        String(row.billable),
        row.clicks,
        row.proxyCalls,
        row.testEvents,
        row.attributedCalls,
        row.grossUsd,
        row.shareUsd,
        row.amountDueUsd,
        row.evidence,
      ].join(',')
    );
  }
  return lines.join('\n') + '\n';
}
