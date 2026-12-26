import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { emptyFunnelCounts, isFunnelEvent, tallyFunnel } from '@/lib/funnel';

export async function GET() {
  try {
    const rows = await prisma.accessLog.findMany({
      where: { channel: 'funnel' },
      select: { mcpTool: true },
    });
    return NextResponse.json({ events: tallyFunnel(rows.map((row) => row.mcpTool)) });
  } catch (error) {
    console.error('Funnel count failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ events: emptyFunnelCounts() });
  }
}

export async function POST() {
  return NextResponse.json(
    { error: 'Funnel events are recorded by the check, claim, and outbound routes.' },
    { status: 405 }
  );
}

export function funnelEventName(value: unknown): string | null {
  return typeof value === 'string' && isFunnelEvent(value) ? value : null;
}
