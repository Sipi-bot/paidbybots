import { NextRequest, NextResponse } from 'next/server';
import { logRequest } from '@/lib/access-log';
import { prisma } from '@/lib/db';
import { siteOrigin } from '@/lib/discovery-docs';
import { fullHealthReport, lookupDirectoryPresence, runSellerHealthReport } from '@/lib/health-report';
import { directoryOrderBy } from '@/lib/ranking';
import { acceptAllowsJson, dispatchMcp, mcpInfoPayload, rpcResponse } from '@/lib/mcp-jsonrpc';
import { probeX402Endpoint } from '@/lib/x402-probe';
import { listingKindOf, publicListingAnd, publicListingWhere } from '@/lib/listing-kind';
import { findPartnerForListing, publicPartnerOffer, referralUrl } from '@/lib/revshare/partners';
import { resolveReferralPartner } from '@/lib/revshare/measurement';
import { isTestReferral } from '@/lib/revshare/attribution';
import { proxyPartnerRequest } from '@/lib/revshare/proxy';
import type { Prisma } from '@prisma/client';
import { ATTRIBUTION_HEADER, discoveryAttribution } from '@/lib/attribution-spec';
import { mcpCorsPreflight, withMcpCors } from '@/lib/mcp-cors';

function textResult(payload: unknown, isError = false) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
  request: NextRequest
) {
  if (name === 'search_services') {
    const filters: Prisma.ListingWhereInput[] = [];
    if (typeof args.query === 'string' && args.query) {
      filters.push({
        OR: [
          { name: { contains: args.query } },
          { description: { contains: args.query } },
          { endpointUrl: { contains: args.query } },
        ],
      });
    }
    if (typeof args.category === 'string' && args.category) filters.push({ category: args.category });
    if (typeof args.network === 'string' && args.network) filters.push({ network: args.network });
    if (typeof args.asset === 'string' && args.asset) filters.push({ asset: args.asset.toUpperCase() });
    if (args.operator_type === 'first_party' || args.operator_type === 'third_party') {
      filters.push({ operatorType: args.operator_type });
    }
    const where = filters.length > 0 ? publicListingAnd(...filters) : publicListingWhere();
    const limit = typeof args.limit === 'number' && args.limit > 0 ? Math.min(args.limit, 50) : 10;
    const listings = await prisma.listing.findMany({
      where,
      take: limit,
      orderBy: directoryOrderBy(),
    });
    return textResult({
      found: listings.length,
      services: listings.map((listing) => ({
        url: listing.endpointUrl,
        name: listing.name,
        description: listing.description,
        price_usd: listing.priceUsd,
        asset: listing.asset,
        network: listing.network,
        operator_type: listing.operatorType,
        source: listing.operatorType === 'third_party' ? listing.source : listing.operatorType,
        source_license: listing.operatorType === 'third_party' ? listing.sourceLicense : null,
        source_url: listing.operatorType === 'third_party' ? listing.sourceUrl : null,
        verified: listing.verified402,
        listing_kind: listingKindOf(listing.listingKind),
        method: listing.method,
        paid_mcp: listing.verified402 && listing.method === 'mcp-jsonrpc',
        last_checked: listing.lastCheckedAt,
        attribution: discoveryAttribution(siteOrigin()),
      })),
    });
  }

  if (name === 'get_service') {
    const url = typeof args.url === 'string' ? args.url : '';
    const listing = url ? await prisma.listing.findUnique({ where: { endpointUrl: url } }) : null;
    if (!listing || !listing.verified402) return textResult({ error: 'Service not found' }, true);
    const partner = await findPartnerForListing(listing);
    return textResult({
      id: listing.id,
      url: listing.endpointUrl,
      name: listing.name,
      description: listing.description,
      payment: {
        price_usd: listing.priceUsd,
        price_atomic: listing.priceAtomic,
        asset: listing.asset,
        network: listing.network,
        pay_to: listing.payTo,
      },
      operator_type: listing.operatorType,
      source: listing.source,
      verified: listing.verified402,
      listing_kind: listingKindOf(listing.listingKind),
      method: listing.method,
      paid_mcp: listing.verified402 && listing.method === 'mcp-jsonrpc',
      last_checked: listing.lastCheckedAt,
      check_status: listing.checkStatus,
      legal: {
        terms_url: listing.termsUrl,
        privacy_url: listing.privacyUrl,
        contact: listing.sellerContact,
      },
      ...(partner
        ? publicPartnerOffer(partner, siteOrigin(), listing.id)
        : {
            attribution: discoveryAttribution(siteOrigin()),
            referral_url: listing.operatorType === 'first_party' ? null : referralUrl(listing.id),
          }),
    });
  }

  if (name === 'call_service') {
    const listingId = typeof args.listing_id === 'string' ? args.listing_id.trim() : '';
    const url = typeof args.url === 'string' ? args.url.trim() : '';
    const listing = listingId
      ? await prisma.listing.findUnique({ where: { id: listingId } })
      : url
        ? await prisma.listing.findUnique({ where: { endpointUrl: url } })
        : null;
    if (!listing || !listing.verified402) return textResult({ error: 'Service not found' }, true);
    const partner = await resolveReferralPartner(listing);
    if (!partner) {
      return textResult(
        {
          error:
            'call_service is not available for this listing. Pay the seller URL directly.',
        },
        true
      );
    }
    const method = typeof args.method === 'string' && args.method.trim() ? args.method.trim() : listing.method || 'GET';
    const search = new URLSearchParams();
    if (args.query && typeof args.query === 'object' && !Array.isArray(args.query)) {
      for (const [key, value] of Object.entries(args.query as Record<string, unknown>)) {
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
          search.set(key, String(value));
        }
      }
    }
    const headers = new Headers();
    headers.set('accept', 'application/json');
    if (typeof args.attribution_ref === 'string' && args.attribution_ref.trim()) {
      headers.set(ATTRIBUTION_HEADER, args.attribution_ref.trim());
    }
    if (typeof args.payment_header === 'string' && args.payment_header.trim()) {
      headers.set('payment-signature', args.payment_header.trim());
      headers.set('x-payment', args.payment_header.trim());
    }
    const body =
      typeof args.body === 'string' && method.toUpperCase() !== 'GET'
        ? new TextEncoder().encode(args.body).buffer
        : null;
    try {
      const result = await proxyPartnerRequest({
        partner,
        method,
        search,
        headers,
        body,
        targetUrl: listing.endpointUrl,
        listingId: listing.id,
        context: {
          channel: 'mcp',
          agentId: typeof args.agent_id === 'string' ? args.agent_id : request.headers.get('user-agent'),
          headers: request.headers,
          kind: 'proxy',
          isTest:
            args.pbb_test === true ||
            args.pbb_test === '1' ||
            isTestReferral({ headers: request.headers }) ||
            (typeof args.attribution_ref === 'string' &&
              isTestReferral({
                headers: { get: (name: string) => (name.toLowerCase() === 'x-paidbybots-ref' ? String(args.attribution_ref) : null) },
              })),
        },
      });
      const text = new TextDecoder().decode(result.body);
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = text;
      }
      return textResult(
        {
          status: result.status,
          paid: Boolean(result.payer) && result.status < 400,
          payer: result.payer,
          payment_required: result.headers.get('payment-required'),
          payment_response: result.headers.get('payment-response'),
          referral_url: publicPartnerOffer(partner, siteOrigin(), listing.id).referral_url,
          attribution_ref: result.attributionRef,
          attribution: publicPartnerOffer(partner, siteOrigin(), listing.id).attribution,
          body: parsed,
        },
        result.status >= 500
      );
    } catch (error) {
      return textResult(
        { error: error instanceof Error ? error.message : 'call_service failed' },
        true
      );
    }
  }

  if (name === 'check_before_pay') {
    const url = typeof args.url === 'string' ? args.url : '';
    const probeResult = await probeX402Endpoint(url);
    const response: Record<string, unknown> = {
      url,
      paid: false,
      check_passed: probeResult.success,
      status: probeResult.status,
      message: probeResult.message,
      options: probeResult.options ?? [],
    };
    if (probeResult.paymentRequirements) {
      response.payment = probeResult.paymentRequirements;
      if (typeof args.max_price_usd === 'number' && probeResult.paymentRequirements.price) {
        response.within_budget = parseFloat(probeResult.paymentRequirements.price) <= args.max_price_usd;
      }
    }
    return textResult(response, !probeResult.success && probeResult.status !== 'solana');
  }

  if (name === 'seller_health_report') {
    const domain = typeof args.domain === 'string' ? args.domain : '';
    const directory = domain
      ? await lookupDirectoryPresence(prisma, domain)
      : { listed: false, verified: false, listingId: null };
    const result = await runSellerHealthReport(domain, { directory, origin: siteOrigin() });
    if (!result.ok) return textResult({ error: result.error, paid: false }, true);
    return textResult(fullHealthReport(result.report));
  }

  if (name === 'list_changes') {
    const days = typeof args.days === 'number' && args.days > 0 ? Math.min(args.days, 90) : 7;
    const limit = typeof args.limit === 'number' && args.limit > 0 ? Math.min(args.limit, 50) : 20;
    const since = new Date();
    since.setDate(since.getDate() - days);
    const changes = await prisma.listing.findMany({
      where: publicListingAnd({ updatedAt: { gte: since } }),
      orderBy: { updatedAt: 'desc' },
      take: limit,
    });
    return textResult({
      period_days: days,
      changes: changes.map((listing) => ({
        url: listing.endpointUrl,
        name: listing.name,
        updated_at: listing.updatedAt,
        operator_type: listing.operatorType,
      })),
    });
  }

  return textResult({ error: 'Unknown tool' }, true);
}

function jsonRpc(status: number, body: unknown | null) {
  if (body === null) return withMcpCors(new NextResponse(null, { status }));
  return withMcpCors(NextResponse.json(body, { status }));
}

export async function POST(request: NextRequest) {
  if (!acceptAllowsJson(request.headers.get('accept'))) {
    return withMcpCors(NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Accept must include application/json or text/event-stream' } },
      { status: 406 }
    ));
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return withMcpCors(NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400 }
    ));
  }

  const messages = Array.isArray(payload) ? payload : [payload];
  const outcomes = [];
  for (const message of messages) {
    const method = message && typeof message === 'object' && typeof (message as { method?: unknown }).method === 'string'
      ? (message as { method: string }).method
      : null;
    const params = message && typeof message === 'object' ? (message as { params?: { name?: unknown } }).params : undefined;
    const toolName = method === 'tools/call' && typeof params?.name === 'string' ? params.name : null;
    await logRequest(request, { path: '/mcp', channel: 'mcp', mcpTool: toolName });
    outcomes.push(await dispatchMcp(message, (name, args) => callTool(name, args, request)));
  }

  if (!Array.isArray(payload)) {
    const response = rpcResponse(outcomes[0] ?? { kind: 'error', id: null, code: -32600, message: 'Invalid Request', httpStatus: 200 });
    return jsonRpc(response.status, response.body);
  }
  if (outcomes.every((outcome) => outcome.kind === 'notification')) {
    return withMcpCors(new NextResponse(null, { status: 202 }));
  }
  const bodies = outcomes
    .map((outcome) => rpcResponse(outcome).body)
    .filter((body) => body !== null);
  return withMcpCors(NextResponse.json(bodies));
}

export async function GET() {
  return withMcpCors(NextResponse.json(mcpInfoPayload(siteOrigin()), {
    status: 200,
    headers: { Allow: 'GET, POST' },
  }));
}

export async function OPTIONS() {
  return mcpCorsPreflight();
}

export async function DELETE() {
  return withMcpCors(NextResponse.json(
    { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Sessions are not stored.' } },
    { status: 405, headers: { Allow: 'POST' } }
  ));
}
