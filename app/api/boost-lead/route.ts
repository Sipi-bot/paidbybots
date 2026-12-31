import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { storeSellerLead } from '@/lib/seller-lead';
import { validateBoostLead } from '@/lib/boost-lead';

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON body is required' }, { status: 400 });
  }
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  // Honeypot: bots that fill the hidden field get a quiet success and no row.
  if (typeof record.company === 'string' && record.company.trim()) {
    return NextResponse.json({ ok: true });
  }
  const lead = validateBoostLead(record);
  if (!lead.ok) {
    return NextResponse.json({ error: lead.error }, { status: 400 });
  }
  try {
    await storeSellerLead(prisma, { ...lead.value, score: 0 });
  } catch (error) {
    console.error('Boost lead store failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Could not save the email. Try again later.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
