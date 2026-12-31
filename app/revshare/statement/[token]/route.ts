import { prisma } from '@/lib/db';
import { generatePartnerStatement } from '@/lib/revshare/generate';
import { statementToCsv } from '@/lib/revshare/statement';
import { previousCalendarMonth } from '@/lib/revshare/window';
import type { PartnerRecord } from '@/lib/revshare/partners';

export const maxDuration = 120;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!/^[a-f0-9]{32,64}$/.test(token)) {
    return new Response('Not found', { status: 404 });
  }
  const partner = await prisma.revsharePartner.findUnique({ where: { statementToken: token } });
  if (!partner || !partner.enabled) return new Response('Not found', { status: 404 });

  const url = new URL(request.url);
  const defaults = previousCalendarMonth(new Date());
  const fromDay = url.searchParams.get('from')?.trim() || defaults.from;
  const toDay = url.searchParams.get('to')?.trim() || defaults.to;
  const format = url.searchParams.get('format')?.trim() || 'html';

  try {
    const statement = await generatePartnerStatement({
      partner: partner as PartnerRecord,
      fromDay,
      toDay,
    });
    const billable = partner.billable !== false;
    const due = billable ? statement.shareUsd : '0';
    if (format === 'csv') {
      const csv = statementToCsv(statement) + `amount_due_usd,${due}\nbillable,${billable}\n`;
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${partner.slug}-${fromDay}-${toDay}.csv"`,
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex',
        },
      });
    }
    const rows = statement.lines
      .map(
        (line) =>
          `<tr><td>${escapeHtml(line.txHash)}</td><td>${escapeHtml(line.blockTime)}</td><td>${escapeHtml(line.amountUsd)}</td><td>${escapeHtml(line.firstChannel)}</td></tr>`
      )
      .join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Revshare statement · ${escapeHtml(partner.name)}</title></head><body>
<h1>Revshare statement</h1>
<p>${escapeHtml(partner.name)} · ${escapeHtml(statement.periodStart)} to ${escapeHtml(statement.periodEnd)}</p>
<p>Attributed settled calls: ${statement.attributedCallCount}</p>
<p>Gross USDC: ${escapeHtml(statement.grossUsd)}</p>
<p>15% share: ${escapeHtml(statement.shareUsd)}</p>
<p>Amount due: ${escapeHtml(due)}${billable ? '' : ' (measurement only; no written revshare agreement)'}</p>
<p>Exact: each line is a settled Base USDC transfer hash from a payer wallet first seen on the PaidByBots referral proxy or MCP call_service, within the attribution window, excluding seller, operator and test wallets.</p>
<p>Not proven: browser clicks, unpaid requests, and payments made directly to the seller URL. If a wallet later pays the seller directly, that later payment can still match. That part is probabilistic.</p>
<p><a href="?from=${escapeHtml(fromDay)}&amp;to=${escapeHtml(toDay)}&amp;format=csv">Download CSV</a></p>
<table><thead><tr><th>Transaction</th><th>Time</th><th>USDC</th><th>Channel</th></tr></thead><tbody>${rows}</tbody></table>
</body></html>`;
    return new Response(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    });
  } catch (error) {
    return new Response(error instanceof Error ? error.message : 'Statement failed', { status: 500 });
  }
}
