import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { storeSellerLead } from '@/lib/seller-lead';
import { validateCheckAlert } from '@/lib/check-alert';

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
  const lead = validateCheckAlert(record);
  if (!lead.ok) {
    return NextResponse.json({ error: lead.error }, { status: 400 });
  }
  try {
    const existing = await prisma.sellerLead.findFirst({
      where: { email: lead.value.email, domain: lead.value.domain, sourcePage: lead.value.sourcePage },
      select: { id: true },
    });
    if (!existing) {
      await storeSellerLead(prisma, {
        ...lead.value,
        score: 0,
        utmSource: null,
        utmMedium: null,
        utmCampaign: null,
        utmContent: null,
        utmTerm: null,
      });
    }
  } catch (error) {
    console.error('Check alert store failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Could not save the email. Try again later.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
