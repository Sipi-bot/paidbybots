import { NextRequest, NextResponse } from 'next/server';
import { hashClientIp } from '@/lib/ip-hash';
import { clientIpFromHeaders } from '@/lib/access-log';
import { CHECK_HOURLY_LIMIT, checkRateDecision, checkReportFromProbe, explainCheck } from '@/lib/check-report';
import { claimHref, submitHref } from '@/lib/directory';
import { prisma } from '@/lib/db';
import { logFunnel } from '@/lib/funnel';
import { originDiscovery } from '@/lib/origin-discovery';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';
import { probeX402Endpoint } from '@/lib/x402-probe';

const HOUR_MS = 60 * 60 * 1000;

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('url')?.trim() ?? '';
  if (!raw) {
    return NextResponse.json({ error: 'url is required', paid: false }, { status: 400 });
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return NextResponse.json({ error: 'url is invalid', paid: false }, { status: 400 });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return NextResponse.json({ error: 'url must be http or https', paid: false }, { status: 400 });
  }
  if (isPrivateOrLocalUrl(parsed.toString())) {
    return NextResponse.json(
      { error: explainCheck({ failureClass: 'private_url', message: '', status: 'invalid' }), paid: false, failureClass: 'private_url' },
      { status: 400 }
    );
  }

  const ip = clientIpFromHeaders(request.headers);
  const hashed = hashClientIp(ip);
  const since = new Date(Date.now() - HOUR_MS);
  const recent = await prisma.accessLog.count({
    where: { hashedIp: hashed.hashedIp, path: '/api/check', timestamp: { gte: since } },
  });
  if (checkRateDecision(recent, CHECK_HOURLY_LIMIT) === 'limit') {
    return NextResponse.json(
      { error: 'Too many checks from this network. Try again later.', paid: false },
      { status: 429 }
    );
  }

  await logFunnel(request, 'check_run', '/api/check');
  const [probe, discovery] = await Promise.all([
    probeX402Endpoint(parsed.toString()),
    originDiscovery(parsed.origin),
  ]);
  const report = checkReportFromProbe(parsed.toString(), probe, discovery);

  return NextResponse.json({
    ...report,
    links: {
      claim: claimHref(parsed.toString()),
      submit: submitHref(parsed.toString()),
    },
  });
}
