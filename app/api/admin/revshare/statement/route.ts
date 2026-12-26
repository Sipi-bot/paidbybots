import { NextRequest, NextResponse } from 'next/server';
import { adminAuthorized } from '@/lib/revshare/admin-auth';
import { generatePartnerStatement } from '@/lib/revshare/generate';
import { findEnabledPartnerBySlug } from '@/lib/revshare/partners';
import { statementToCsv } from '@/lib/revshare/statement';
import { previousCalendarMonth } from '@/lib/revshare/window';

export const maxDuration = 120;

export async function GET(request: NextRequest) {
  if (!adminAuthorized(request.headers)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const partnerSlug = request.nextUrl.searchParams.get('partner')?.trim() || '';
  if (!partnerSlug) {
    return NextResponse.json({ error: 'partner is required' }, { status: 400 });
  }
  const partner = await findEnabledPartnerBySlug(partnerSlug);
  if (!partner) {
    return NextResponse.json({ error: 'Unknown partner' }, { status: 404 });
  }

  const defaults = previousCalendarMonth(new Date());
  const fromDay = request.nextUrl.searchParams.get('from')?.trim() || defaults.from;
  const toDay = request.nextUrl.searchParams.get('to')?.trim() || defaults.to;
  const format = request.nextUrl.searchParams.get('format')?.trim() || 'json';
  const persist = request.nextUrl.searchParams.get('persist') === '1';

  try {
    const statement = await generatePartnerStatement({
      partner,
      fromDay,
      toDay,
      persist,
    });
    if (format === 'csv') {
      return new NextResponse(statementToCsv(statement), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${partner.slug}-${fromDay}-${toDay}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    return NextResponse.json(statement, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Revshare statement failed:', error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Statement failed' },
      { status: 500 }
    );
  }
}
