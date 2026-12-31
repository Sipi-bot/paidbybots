import { NextRequest, NextResponse } from 'next/server';
import { adminAuthorized } from '@/lib/revshare/admin-auth';
import { buildMonthlyRevshareReport, currentUtcMonth, monthlyReportToCsv } from '@/lib/revshare/monthly';

export const maxDuration = 120;

export async function GET(request: NextRequest) {
  if (!adminAuthorized(request.headers)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const month = request.nextUrl.searchParams.get('month')?.trim() || currentUtcMonth();
  const format = request.nextUrl.searchParams.get('format')?.trim() || 'json';
  try {
    const report = await buildMonthlyRevshareReport(month);
    if (format === 'csv') {
      return new NextResponse(monthlyReportToCsv(report), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="revshare-${month}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    return NextResponse.json(report, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Report failed' },
      { status: 400 }
    );
  }
}
