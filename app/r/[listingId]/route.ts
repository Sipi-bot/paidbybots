import { NextRequest } from 'next/server';
import { loadReferralListing, resolveReferralPartner } from '@/lib/revshare/measurement';
import { isTestReferral } from '@/lib/revshare/attribution';
import { proxyPartnerRequest, proxyResponse } from '@/lib/revshare/proxy';

export const maxDuration = 30;

async function handle(request: NextRequest, listingId: string) {
  const listing = await loadReferralListing(listingId);
  const partner = listing ? await resolveReferralPartner(listing) : null;
  if (!partner || !listing) {
    return Response.json({ error: 'No revshare referral route for that listing' }, { status: 404 });
  }
  const agentId =
    request.nextUrl.searchParams.get('agent') ||
    request.nextUrl.searchParams.get('agent_id') ||
    request.headers.get('x-agent-id');
  try {
    const result = await proxyPartnerRequest({
      partner,
      method: request.method,
      search: request.nextUrl.searchParams,
      headers: request.headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? null : await request.arrayBuffer(),
      targetUrl: listing.endpointUrl,
      listingId: listing.id,
      context: {
        channel: 'referral',
        agentId,
        headers: request.headers,
        kind: 'proxy',
        isTest: isTestReferral({ search: request.nextUrl.searchParams, headers: request.headers }),
      },
    });
    return proxyResponse(result);
  } catch (error) {
    console.error('Referral proxy failed:', error instanceof Error ? error.message : error);
    return Response.json({ error: 'Referral proxy failed' }, { status: 502 });
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ listingId: string }> }
) {
  const { listingId } = await context.params;
  return handle(request, listingId);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ listingId: string }> }
) {
  const { listingId } = await context.params;
  return handle(request, listingId);
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':
        'Content-Type, Accept, PAYMENT-SIGNATURE, X-PAYMENT, PAYMENT-IDENTIFIER, X-Agent-Id, X-PaidByBots-Ref',
      'Access-Control-Expose-Headers':
        'PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE, X-PaidByBots-Ref',
    },
  });
}
