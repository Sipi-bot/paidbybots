import { isPrivateOrLocalUrl } from '@/lib/ssrf';
import { captureReferral, isTestReferral, type ReferralContext } from '@/lib/revshare/attribution';
import type { PartnerRecord } from '@/lib/revshare/partners';
import { payerFromPaymentHeader, paymentHeaderFrom } from '@/lib/revshare/wallets';
import { ATTRIBUTION_HEADER, resolveAttributionMarker } from '@/lib/attribution-spec';

const PROXY_TIMEOUT_MS = 15_000;
const FORWARD_REQUEST_HEADERS = [
  'accept',
  'content-type',
  'payment-signature',
  'x-payment',
  'payment-identifier',
] as const;
const FORWARD_RESPONSE_HEADERS = [
  'content-type',
  'payment-required',
  'payment-response',
  'x-payment-response',
  'cache-control',
] as const;

export type ProxyResult = {
  status: number;
  headers: Headers;
  body: ArrayBuffer;
  payer: string | null;
  attributionRef: string;
};

function sellerUrl(endpointUrl: string, search: URLSearchParams): string {
  const target = new URL(endpointUrl);
  for (const [key, value] of search.entries()) {
    if (key === 'agent' || key === 'agent_id' || key === 'pbb_test') continue;
    target.searchParams.append(key, value);
  }
  return target.toString();
}

function requestHeaders(source: Headers, attributionRef: string): Headers {
  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = source.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has('accept')) headers.set('accept', 'application/json');
  headers.set(ATTRIBUTION_HEADER, attributionRef);
  headers.set('user-agent', 'PaidByBotsReferral/1.0 (+https://paidbybots.com/attribution-spec)');
  return headers;
}

function responseHeaders(source: Headers, attributionRef: string): Headers {
  const headers = new Headers();
  for (const name of FORWARD_RESPONSE_HEADERS) {
    const value = source.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('cache-control', 'no-store');
  headers.set('access-control-allow-origin', '*');
  headers.set(
    'access-control-expose-headers',
    `PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE, ${ATTRIBUTION_HEADER}`
  );
  headers.set('x-paidbybots-referral', '1');
  headers.set(ATTRIBUTION_HEADER, attributionRef);
  return headers;
}

export async function proxyPartnerRequest(input: {
  partner: PartnerRecord;
  method: string;
  search: URLSearchParams;
  headers: Headers;
  body?: ArrayBuffer | null;
  context: ReferralContext;
  targetUrl?: string;
  listingId?: string;
}): Promise<ProxyResult> {
  const targetUrl = input.targetUrl || input.partner.endpointUrl;
  if (isPrivateOrLocalUrl(targetUrl)) {
    throw new Error('Partner endpoint is not a public URL');
  }

  const attributionRef = resolveAttributionMarker({
    supplied: input.headers.get(ATTRIBUTION_HEADER),
    seller: input.partner.slug,
    campaign: input.context.channel === 'mcp' ? 'mcp' : 'referral',
  });
  const paymentHeader = paymentHeaderFrom(input.headers);
  const payer = payerFromPaymentHeader(paymentHeader);
  const isTest = input.context.isTest ?? isTestReferral({ search: input.search, headers: input.headers });
  await captureReferral(
    input.partner,
    { ...input.context, kind: input.context.kind ?? 'proxy', isTest },
    payer,
    input.listingId || input.partner.listingId
  );

  const method = input.method.toUpperCase();
  const init: RequestInit = {
    method,
    headers: requestHeaders(input.headers, attributionRef),
    redirect: 'manual',
    signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
  };
  if (method !== 'GET' && method !== 'HEAD' && input.body && input.body.byteLength > 0) {
    init.body = input.body;
  }

  const upstream = await fetch(sellerUrl(targetUrl, input.search), init);
  const body = await upstream.arrayBuffer();
  return {
    status: upstream.status,
    headers: responseHeaders(upstream.headers, attributionRef),
    body,
    payer,
    attributionRef,
  };
}

export function proxyResponse(result: ProxyResult): Response {
  return new Response(result.body, {
    status: result.status,
    headers: result.headers,
  });
}
