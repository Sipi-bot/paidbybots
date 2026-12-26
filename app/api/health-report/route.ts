import { NextRequest, NextResponse } from 'next/server';
import { clientIpFromHeaders, logRequest } from '@/lib/access-log';
import { prisma } from '@/lib/db';
import { siteOrigin } from '@/lib/discovery-docs';
import { healthRateDecision } from '@/lib/health-rate-limit';
import { fullHealthReport, lookupDirectoryPresence, publicHealthSummary, runSellerHealthReport } from '@/lib/health-report';
import { parseSellerDomain } from '@/lib/health-ssrf';
import { hashClientIp } from '@/lib/ip-hash';
import { storeSellerLead, validateSellerLead } from '@/lib/seller-lead';

const HOUR_MS = 60 * 60 * 1000;

async function recentHealthCalls(request: NextRequest): Promise<number> {
  const ip = clientIpFromHeaders(request.headers);
  const hashed = hashClientIp(ip);
  const since = new Date(Date.now() - HOUR_MS);
  return prisma.accessLog.count({
    where: { hashedIp: hashed.hashedIp, path: '/api/health-report', timestamp: { gte: since } },
  });
}

async function buildReport(domain: string) {
  const directory = await lookupDirectoryPresence(prisma, domain);
  return runSellerHealthReport(domain, { directory, origin: siteOrigin() });
}

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('domain')?.trim() ?? '';
  const parsed = parseSellerDomain(raw);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, paid: false }, { status: 400 });
  }

  const recent = await recentHealthCalls(request);
  if (healthRateDecision(recent) === 'limit') {
    return NextResponse.json(
      { error: 'Too many health reports from this network. Try again later.', paid: false },
      { status: 429 }
    );
  }

  await logRequest(request, { path: '/api/health-report', channel: 'rest' });
  const result = await buildReport(parsed.domain);
  if (!result.ok) {
    return NextResponse.json({ error: result.error, paid: false }, { status: result.blocked ? 400 : 502 });
  }
  return NextResponse.json(publicHealthSummary(result.report));
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON body is required', paid: false }, { status: 400 });
  }
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const domainRaw = typeof record.domain === 'string' ? record.domain : '';
  const parsed = parseSellerDomain(domainRaw);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, paid: false }, { status: 400 });
  }

  const recent = await recentHealthCalls(request);
  if (healthRateDecision(recent) === 'limit') {
    return NextResponse.json(
      { error: 'Too many health reports from this network. Try again later.', paid: false },
      { status: 429 }
    );
  }

  await logRequest(request, { path: '/api/health-report', channel: 'rest' });
  const result = await buildReport(parsed.domain);
  if (!result.ok) {
    return NextResponse.json({ error: result.error, paid: false }, { status: result.blocked ? 400 : 502 });
  }

  const lead = validateSellerLead({
    email: record.email,
    domain: parsed.domain,
    consent: record.consent,
    score: result.report.score,
    utmSource: record.utmSource ?? record.utm_source,
    utmMedium: record.utmMedium ?? record.utm_medium,
    utmCampaign: record.utmCampaign ?? record.utm_campaign,
    utmContent: record.utmContent ?? record.utm_content,
    utmTerm: record.utmTerm ?? record.utm_term,
    sourcePage: record.sourcePage ?? record.source_page ?? record.landing_path ?? '/health',
  });
  if (!lead.ok) {
    return NextResponse.json({ error: lead.error, paid: false }, { status: 400 });
  }

  await storeSellerLead(prisma, lead.value);
  return NextResponse.json(fullHealthReport(result.report));
}
