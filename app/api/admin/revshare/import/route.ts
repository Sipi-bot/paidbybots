import { NextRequest, NextResponse } from 'next/server';
import { adminAuthorized } from '@/lib/revshare/admin-auth';
import { parseSellerLogCsv, type SellerLogEntry } from '@/lib/revshare/marker-match';
import { prisma } from '@/lib/db';

export const maxDuration = 60;

type ImportBody = {
  partnerSlug?: string;
  format?: 'csv' | 'json';
  csv?: string;
  rows?: Array<{
    marker?: string;
    tx_hash?: string;
    txHash?: string;
    route?: string | null;
    amount?: string | null;
    amountAtomic?: string | null;
    time?: string | null;
  }>;
};

/**
 * Admin-only seller log import for marker_log_match revshare verification.
 * Accepts CSV or JSON: { marker, tx_hash, route?, amount?, time? }.
 * Never public; requires adminAuthorized().
 */
export async function POST(request: NextRequest) {
  if (!adminAuthorized(request.headers)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let entries: SellerLogEntry[] = [];
  let partnerSlug = request.nextUrl.searchParams.get('partner')?.trim() || '';

  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
  if (contentType.includes('text/csv') || contentType.includes('text/plain')) {
    const csvText = await request.text();
    entries = parseSellerLogCsv(csvText);
  } else {
    let body: ImportBody;
    try {
      body = (await request.json()) as ImportBody;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    if (body.partnerSlug) partnerSlug = body.partnerSlug.trim();
    if (body.csv) {
      entries = parseSellerLogCsv(body.csv);
    } else if (Array.isArray(body.rows)) {
      entries = body.rows.map((r) => ({
        marker: (r.marker ?? '').trim(),
        txHash: (r.tx_hash ?? r.txHash ?? '').trim(),
        route: r.route ?? null,
        amountAtomic: (r.amountAtomic ?? r.amount ?? null) || null,
        occurredAt: r.time ? new Date(r.time) : null,
      }));
    } else {
      return NextResponse.json({ error: 'Provide csv or rows[]' }, { status: 400 });
    }
  }

  if (!partnerSlug) {
    return NextResponse.json({ error: 'partnerSlug (or ?partner=) is required' }, { status: 400 });
  }

  const partner = await prisma.revsharePartner.findUnique({ where: { slug: partnerSlug } });
  if (!partner) {
    return NextResponse.json({ error: `Partner not found: ${partnerSlug}` }, { status: 404 });
  }

  let updated = 0;
  let unmatched = 0;
  const now = new Date();

  for (const row of entries) {
    if (!row.marker || !row.txHash) {
      unmatched += 1;
      continue;
    }
    const existing = await prisma.revshareMarkerEvent.findUnique({
      where: { marker: row.marker },
    });
    if (!existing || existing.partnerId !== partner.id) {
      unmatched += 1;
      continue;
    }
    await prisma.revshareMarkerEvent.update({
      where: { id: existing.id },
      data: {
        txHash: row.txHash.toLowerCase(),
        route: row.route ?? existing.route,
        amountAtomic: row.amountAtomic ?? existing.amountAtomic,
        importedAt: now,
      },
    });
    updated += 1;
  }

  return NextResponse.json({
    partner: partner.slug,
    received: entries.length,
    matchedAndSaved: updated,
    unmatched,
  });
}
