import { prisma } from '@/lib/db';
import { directoryOrderBy } from '@/lib/ranking';
import { publicListingAnd } from '@/lib/listing-kind';
import { clientIpFromHeaders } from '@/lib/access-log';
import { probeX402Endpoint, type ProbeResult } from '@/lib/x402-probe';
import {
  compareDeclaredVsLive,
  parsePriceUsd,
  type MismatchField,
  type TransparencyTerms,
} from '@/lib/price-transparency';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';
import { safeProbeRequest } from '@/lib/probe-transport';
import {
  ATTRIBUTION_HEADER,
  attributionSpecUrl,
  makeAttributionMarker,
  parseAttributionMarker,
  resolveAttributionMarker,
} from '@/lib/attribution-spec';
import { findPartnerForListing } from '@/lib/revshare/partners';
import { captureReferral, isTestReferral } from '@/lib/revshare/attribution';
import { validateArgsAgainstSchema } from '@/lib/mcp-args';
import type { Prisma } from '@prisma/client';

export const CATALOG_SERVER_INFO = {
  name: 'paidbybots-catalog',
  title: 'PaidByBots Catalog MCP',
  version: '1.0.0',
} as const;

export const CATALOG_INSTRUCTIONS =
  'Paid, whole-catalog access to the PaidByBots directory of verified x402 APIs. ' +
  'search_catalog lists endpoints with name, description, price, network, payTo, seller and last health check. ' +
  'get_endpoint returns the full schema, an example request and the live 402 terms fetched fresh, and hides the endpoint when the live 402 no longer matches the catalog. ' +
  'call_endpoint forwards the request to the seller with the buyer payment header unchanged: payment goes directly to the seller payTo wallet and PaidByBots never signs or custodies funds. ' +
  'Every forwarded call carries an X-PaidByBots header, an X-PaidByBots-Ref marker header and a pbb_ref=1 query parameter so the seller can see the call came via PaidByBots; each call is logged (endpoint, time, settled transaction, amount) so the 15% revshare on calls we originate can be verified. ' +
  'Fail closed: nothing is forwarded when the live 402 check fails or the live terms mismatch, and an upstream error is never retried with a payment. Spec: https://paidbybots.com/attribution-spec.';

const READ_ONLY_CLOSED = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const READ_ONLY_OPEN = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;
const WRITE_OPEN = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } as const;

const CATALOG_TOOL_DEFINITIONS = [
  {
    name: 'search_catalog',
    title: 'Search the paid catalog',
    description:
      'Search every listed x402 endpoint PaidByBots can forward a payment to: name, description, price, network, payTo, seller and last health check. Listings whose live 402 stopped matching the catalog are hidden. Catalog read only.',
    annotations: { title: 'Search the paid catalog', ...READ_ONLY_CLOSED },
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 200, description: 'Keyword matched against name, description and URL' },
        category: { type: 'string', maxLength: 100 },
        max_price: { type: 'number', minimum: 0, description: 'Maximum listed price in USD' },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
        offset: { type: 'integer', minimum: 0, default: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_endpoint',
    title: 'Get one endpoint with live 402 terms',
    description:
      'Get one catalog endpoint in full by id: schema fields, example request, and the live 402 terms fetched fresh from the seller. Hides the endpoint when the live 402 no longer matches the catalog price or payTo; flagged endpoints are never served by call_endpoint. Unpaid probe of the seller.',
    annotations: { title: 'Get one endpoint with live 402 terms', ...READ_ONLY_OPEN },
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', minLength: 1, maxLength: 64, description: 'The listing id from search_catalog' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'call_endpoint',
    title: 'Call an endpoint with direct payment',
    description:
      'Forward a request to a listed seller. The buyer payment header is forwarded unchanged and payment settles directly to the seller payTo wallet; PaidByBots never signs or custodies funds. Adds X-PaidByBots, X-PaidByBots-Ref and pbb_ref=1 so the seller sees the call came via PaidByBots, and logs endpoint, time, settled transaction and amount for revshare verification. Refuses to forward when the live 402 no longer matches the catalog. Not read-only.',
    annotations: { title: 'Call an endpoint with direct payment', ...WRITE_OPEN },
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', minLength: 1, maxLength: 64, description: 'The listing id from search_catalog' },
        params: { type: 'object', description: 'Query parameters forwarded to the seller' },
        body: { type: 'string', description: 'Optional request body for POST' },
        method: { type: 'string', enum: ['GET', 'POST'], description: 'HTTP method (default: the listed method)' },
        payment: {
          type: 'string',
          description: 'Buyer-signed x402 payment header value (X-PAYMENT). Forwarded unchanged to the seller.',
        },
        attribution_ref: {
          type: 'string',
          maxLength: 128,
          description: 'Optional pbb_<seller>_<campaign>_<nonce> marker from an earlier call. Reissued when it names another seller.',
        },
        agent_id: { type: 'string', maxLength: 120, description: 'Stable identifier for the calling agent' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
] as const;

export const CATALOG_MCP_TOOLS = CATALOG_TOOL_DEFINITIONS.map((tool) => ({ ...tool })) as Array<
  Record<string, unknown> & { name: string }
>;

export const CATALOG_TOOL_NAMES: string[] = CATALOG_MCP_TOOLS.map((tool) => tool.name);

export type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

export function structuredResult(payload: Record<string, unknown>, isError = false): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    ...(isError ? { isError: true } : {}),
  };
}

function toolError(code: string, message: string, extra: Record<string, unknown> = {}): ToolResult {
  return structuredResult({ error: { code, message, ...extra } }, true);
}

export function validateCatalogArgs(toolName: string, args: Record<string, unknown>): string | null {
  const tool = CATALOG_MCP_TOOLS.find((item) => item.name === toolName);
  if (!tool) return null;
  return validateArgsAgainstSchema(tool as never, toolName, args);
}

// --- Per-IP rate limits (fail closed, in-memory like the submit API) ---

export const CATALOG_SEARCH_RATE_LIMIT = 60;
export const CATALOG_CALL_RATE_LIMIT = 12;
const RATE_WINDOW_MS = 60 * 60 * 1000;

const rateStores: Record<string, Map<string, { count: number; resetAt: number }>> = {
  search: new Map(),
  call: new Map(),
};

function rateDecision(
  bucket: 'search' | 'call',
  ip: string,
  limit: number,
  now = Date.now()
): 'allow' | 'limit' {
  const store = rateStores[bucket];
  const entry = store.get(ip);
  if (!entry || entry.resetAt <= now) {
    store.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return 'allow';
  }
  entry.count += 1;
  return entry.count > limit ? 'limit' : 'allow';
}

// --- Attribution log (endpoint, time, settled tx, amount) ---

export type CatalogAttributionEntry = {
  endpointId: string;
  endpointUrl: string;
  timestamp: string;
  settledTx: string | null | 'unsettled';
  amount: string | null;
  sellerPayTo: string | null;
};

const attributionLog: CatalogAttributionEntry[] = [];

/**
 * Listing ids whose live 402 was seen mismatching the catalog in this process.
 * Mirrors the persisted priceMatchesListing=false flag so a flagged endpoint is
 * never served, even without re-probing.
 */
const mismatchFlaggedIds = new Set<string>();

export function attributionLogForTests(): CatalogAttributionEntry[] {
  return [...attributionLog];
}

export function resetCatalogStateForTests(): void {
  attributionLog.length = 0;
  mismatchFlaggedIds.clear();
  rateStores.search.clear();
  rateStores.call.clear();
}

// --- Forward transport (SSRF-safe, DNS-pinned via safeProbeRequest) ---

export const CATALOG_FORWARD_TIMEOUT_MS = 15_000;
export const PBB_SEEN_HEADER = 'X-PaidByBots';
export const PBB_REF_PARAM = 'pbb_ref';
const PBB_REF_VALUE = '1';

export type ForwardOutcome = {
  status: number;
  headers: Headers;
  bodyText: string;
};

type AxiosLikeError = {
  response?: { status: number; headers: unknown; data: unknown };
};

function headersFromRecord(source: unknown): Headers {
  const headers = new Headers();
  if (source && typeof source === 'object') {
    for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
      if (typeof value === 'string') headers.set(key, value);
      else if (Array.isArray(value)) headers.set(key, value.join(', '));
    }
  }
  return headers;
}

function bodyToText(data: unknown): string {
  if (typeof data === 'string') return data;
  try {
    return JSON.stringify(data ?? null);
  } catch {
    return '';
  }
}

async function defaultForward(input: {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string | null;
}): Promise<ForwardOutcome> {
  try {
    const response = await safeProbeRequest({
      url: input.url,
      method: input.method,
      headers: input.headers,
      data: input.body ?? undefined,
      timeout: CATALOG_FORWARD_TIMEOUT_MS,
      maxRedirects: 0,
      transformResponse: [(data: unknown) => data],
    });
    return {
      status: response.status,
      headers: headersFromRecord(response.headers),
      bodyText: bodyToText(response.data),
    };
  } catch (error) {
    const axiosLike = error as AxiosLikeError;
    if (axiosLike && axiosLike.response) {
      return {
        status: axiosLike.response.status,
        headers: headersFromRecord(axiosLike.response.headers),
        bodyText: bodyToText(axiosLike.response.data),
      };
    }
    throw error;
  }
}

// --- Settlement receipt (seller PAYMENT-RESPONSE / X-PAYMENT-RESPONSE) ---

export type SettlementReceipt = {
  tx: string | null;
  payer: string | null;
  success: boolean | null;
};

function receiptFromRecord(record: Record<string, unknown>): SettlementReceipt | null {
  const settlement = record.settlement && typeof record.settlement === 'object' && !Array.isArray(record.settlement)
    ? (record.settlement as Record<string, unknown>)
    : record;
  const tx = typeof settlement.transaction === 'string' ? settlement.transaction : null;
  const payer = typeof settlement.payer === 'string' ? settlement.payer : null;
  const success = typeof record.success === 'boolean' ? record.success : null;
  if (tx === null && payer === null && success === null) return null;
  return { tx, payer, success };
}

export function parseSettlementHeader(value: string | null | undefined): SettlementReceipt | null {
  if (!value) return null;
  const text = value.trim();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    try {
      parsed = JSON.parse(Buffer.from(text, 'base64').toString('utf8'));
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return receiptFromRecord(parsed as Record<string, unknown>);
}

// --- Shared helpers ---

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function sellerSegment(endpointUrl: string): string {
  try {
    return new URL(endpointUrl).host;
  } catch {
    return 'seller';
  }
}

function declaredTerms(listing: {
  priceUsd: string | null;
  asset: string | null;
  network: string | null;
  payTo: string | null;
}): TransparencyTerms {
  return {
    priceUsd: listing.priceUsd,
    asset: listing.asset,
    network: listing.network,
    payTo: listing.payTo,
  };
}

function liveTermsFromProbe(probe: ProbeResult): (TransparencyTerms & { priceAtomic: string | null }) | null {
  if (!probe.paymentRequirements?.payTo) return null;
  const requirements = probe.paymentRequirements;
  return {
    priceUsd: requirements.price,
    price: requirements.price,
    priceAtomic: requirements.priceAtomic ?? null,
    asset: requirements.asset,
    network: requirements.network,
    payTo: requirements.payTo,
  };
}

/** Public mismatch field names: the catalog calls the amount "price". */
function publicMismatchFields(mismatches: MismatchField[]): string[] {
  return mismatches.map((field) => (field === 'amount' ? 'price' : field));
}

function storedMismatchFields(value: string | null | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((field) => (field === 'amount' ? 'price' : field));
}

async function persistMismatchFlag(listingId: string, fields: string[]): Promise<void> {
  const stored = fields.map((field) => (field === 'price' ? 'amount' : field)).join(',');
  try {
    await prisma.listing.update({
      where: { id: listingId },
      data: { priceMatchesListing: false, priceMismatchFields: stored },
    });
  } catch (error) {
    console.error('Mismatch flag failed:', error instanceof Error ? error.message : error);
  }
}


export type CatalogDeps = {
  probe?: (url: string) => Promise<ProbeResult>;
  forward?: (input: { url: string; method: string; headers: Record<string, string>; body?: string | null }) => Promise<ForwardOutcome>;
  headers?: { get(name: string): string | null };
};

function parseParams(params: unknown): Array<[string, string]> {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return [];
  const out: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out.push([key, String(value)]);
    }
  }
  return out;
}

export async function callCatalogTool(
  name: string,
  args: Record<string, unknown>,
  deps: CatalogDeps = {}
): Promise<ToolResult> {
  const invalid = validateCatalogArgs(name, args);
  if (invalid) return toolError('invalid_args', invalid);

  if (name === 'search_catalog') {
    if (deps.headers) {
      const ip = clientIpFromHeaders(deps.headers);
      if (rateDecision('search', ip, CATALOG_SEARCH_RATE_LIMIT) === 'limit') {
        return toolError('rate_limited', 'Rate limit reached for search_catalog. Try again later.');
      }
    }
    const filters: Prisma.ListingWhereInput[] = [{ priceMatchesListing: { not: false } }];
    if (typeof args.query === 'string' && args.query.trim()) {
      const query = args.query.trim();
      filters.push({
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { description: { contains: query, mode: 'insensitive' } },
          { endpointUrl: { contains: query, mode: 'insensitive' } },
        ],
      });
    }
    if (typeof args.category === 'string' && args.category.trim()) filters.push({ category: args.category.trim() });
    const limit = typeof args.limit === 'number' ? args.limit : 10;
    const offset = typeof args.offset === 'number' ? args.offset : 0;
    const maxPrice = typeof args.max_price === 'number' ? args.max_price : null;
    const where = publicListingAnd(...filters);
    const total = await prisma.listing.count({ where });
    const rows = await prisma.listing.findMany({
      where,
      skip: offset,
      take: maxPrice === null ? limit : 500,
      orderBy: directoryOrderBy(),
    });
    const filtered =
      maxPrice === null
        ? rows
        : rows.filter((row) => {
            const price = parsePriceUsd(row.priceUsd);
            return price !== null && price <= maxPrice;
          });
    const picked = filtered.slice(0, limit);
    return structuredResult({
      total,
      offset,
      returned: picked.length,
      results: picked.map((listing) => ({
        id: listing.id,
        name: listing.name,
        description: listing.description,
        price_usd: listing.priceUsd,
        asset: listing.asset,
        network: listing.network,
        pay_to: listing.payTo,
        method: listing.method,
        seller: {
          operator_type: listing.operatorType,
          website: listing.sellerWebsite,
        },
        last_health_check: {
          status: listing.checkStatus,
          checked_at: iso(listing.lastCheckedAt),
          message: listing.checkMessage ?? null,
        },
      })),
    });
  }

  if (name === 'get_endpoint') {
    const id = String(args.id).trim();
    const listing = await prisma.listing.findUnique({ where: { id } });
    if (!listing || !listing.verified402) {
      return toolError('not_found', 'No listed endpoint for id ' + id + '. Use search_catalog.');
    }
    if (listing.priceMatchesListing === false || mismatchFlaggedIds.has(listing.id)) {
      return toolError(
        'mismatch_hidden',
        'This endpoint is hidden: its live 402 stopped matching the catalog (' +
          storedMismatchFields(listing.priceMismatchFields).join(', ') +
          '). It is never served until the seller fixes the mismatch.',
        { id: listing.id, url: listing.endpointUrl, mismatch_fields: storedMismatchFields(listing.priceMismatchFields) }
      );
    }
    const probe = deps.probe ?? ((target: string) => probeX402Endpoint(target));
    let probeResult: ProbeResult;
    try {
      probeResult = await probe(listing.endpointUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'probe failed';
      return toolError('probe_failed', 'Fail closed: the live 402 check failed (' + message + ').', {
        id: listing.id,
        url: listing.endpointUrl,
      });
    }
    const live = liveTermsFromProbe(probeResult);
    if (!probeResult.success || !live) {
      return toolError(
        'probe_failed',
        'Fail closed: no usable live 402 terms (' + probeResult.message + '). The endpoint is not served.',
        { id: listing.id, url: listing.endpointUrl }
      );
    }
    const comparison = compareDeclaredVsLive(declaredTerms(listing), live);
    if (comparison.status === 'mismatch') {
      const fields = publicMismatchFields(comparison.mismatches);
      mismatchFlaggedIds.add(listing.id);
      await persistMismatchFlag(listing.id, comparison.mismatches);
      return toolError(
        'mismatch_hidden',
        'The live 402 no longer matches the catalog (' +
          fields.join(', ') +
          '). This endpoint is flagged and hidden; call_endpoint never serves it.',
        { id: listing.id, url: listing.endpointUrl, mismatch_fields: fields }
      );
    }
    const requirements = probeResult.paymentRequirements;
    return structuredResult({
      id: listing.id,
      url: listing.endpointUrl,
      name: listing.name,
      description: listing.description,
      category: listing.category,
      listing_kind: listing.listingKind,
      method: listing.method,
      catalog_terms: {
        price_usd: listing.priceUsd,
        price_atomic: listing.priceAtomic,
        asset: listing.asset,
        network: listing.network,
        pay_to: listing.payTo,
        x402_version: listing.x402Version,
      },
      live_terms: {
        price_usd: live.priceUsd ?? live.price ?? null,
        price_atomic: live.priceAtomic,
        asset: live.asset,
        network: live.network,
        pay_to: live.payTo,
        probe_status: probeResult.status,
        checked_at: new Date().toISOString(),
        accepts: (probeResult.options ?? []).map((option) => ({
          price: option.price,
          price_atomic: option.priceAtomic,
          asset: option.asset,
          network: option.network,
          pay_to: option.payTo,
        })),
      },
      match: comparison.status,
      mismatches: [],
      callable: comparison.status === 'match',
      live_check_message: probeResult.message,
      seller: {
        operator_type: listing.operatorType,
        website: listing.sellerWebsite,
        terms_url: listing.termsUrl,
        privacy_url: listing.privacyUrl,
        contact: listing.sellerContact,
      },
      last_health_check: {
        status: listing.checkStatus,
        checked_at: iso(listing.lastCheckedAt),
      },
      example_request: {
        method: listing.method || 'GET',
        url: listing.endpointUrl,
        headers: {
          'X-PAYMENT': '<buyer-signed x402 X-PAYMENT header for this endpoint>',
        },
        note: 'The amount, asset, network and payTo to pay come from the live terms above, not from this example.',
      },
      payment_requirements: requirements ?? null,
    });
  }

  if (name === 'call_endpoint') {
    if (deps.headers) {
      const ip = clientIpFromHeaders(deps.headers);
      if (rateDecision('call', ip, CATALOG_CALL_RATE_LIMIT) === 'limit') {
        return toolError('rate_limited', 'Rate limit reached for call_endpoint. Try again later.');
      }
    }
    const id = String(args.id).trim();
    const listing = await prisma.listing.findUnique({ where: { id } });
    if (!listing || !listing.verified402) {
      return toolError('not_found', 'No listed endpoint for id ' + id + '. Use search_catalog.');
    }
    if (isPrivateOrLocalUrl(listing.endpointUrl)) {
      return toolError('probe_failed', 'Fail closed: the listed endpoint targets a private or local host.', {
        id: listing.id,
        url: listing.endpointUrl,
      });
    }
    if (listing.priceMatchesListing === false || mismatchFlaggedIds.has(listing.id)) {
      return toolError(
        'mismatch_hidden',
        'This endpoint is flagged: its live 402 stopped matching the catalog (' +
          storedMismatchFields(listing.priceMismatchFields).join(', ') +
          '). It is never served until the seller fixes the mismatch.',
        { id: listing.id, url: listing.endpointUrl, mismatch_fields: storedMismatchFields(listing.priceMismatchFields) }
      );
    }

    const probe = deps.probe ?? ((target: string) => probeX402Endpoint(target));
    let probeResult: ProbeResult;
    try {
      probeResult = await probe(listing.endpointUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'probe failed';
      return toolError('probe_failed', 'Fail closed: the live 402 check failed (' + message + '). Nothing was forwarded and no charge was made.', {
        id: listing.id,
        url: listing.endpointUrl,
      });
    }
    const live = liveTermsFromProbe(probeResult);
    if (!probeResult.success || !live) {
      return toolError(
        'probe_failed',
        'Fail closed: no usable live 402 terms (' +
          probeResult.message +
          '). Nothing was forwarded and no charge was made.',
        { id: listing.id, url: listing.endpointUrl }
      );
    }
    const comparison = compareDeclaredVsLive(declaredTerms(listing), live);
    if (comparison.status === 'mismatch') {
      const fields = publicMismatchFields(comparison.mismatches);
      mismatchFlaggedIds.add(listing.id);
      await persistMismatchFlag(listing.id, comparison.mismatches);
      attributionLog.push({
        endpointId: listing.id,
        endpointUrl: listing.endpointUrl,
        timestamp: new Date().toISOString(),
        settledTx: 'unsettled',
        amount: null,
        sellerPayTo: listing.payTo ?? null,
      });
      return toolError(
        'mismatch_hidden',
        'Fail closed: the live 402 no longer matches the catalog (' +
          fields.join(', ') +
          '). The endpoint is flagged, nothing was forwarded and no charge was made.',
        { id: listing.id, url: listing.endpointUrl, mismatch_fields: fields }
      );
    }

    const seller = sellerSegment(listing.endpointUrl);
    const suppliedMarker = parseAttributionMarker(
      typeof args.attribution_ref === 'string' ? args.attribution_ref : null
    );
    const marker = resolveAttributionMarker({
      supplied: typeof args.attribution_ref === 'string' ? args.attribution_ref : null,
      seller,
      campaign: 'mcp-catalog',
    });
    const method = (typeof args.method === 'string' && args.method.trim() ? args.method : listing.method || 'GET').toUpperCase();
    const payment = typeof args.payment === 'string' && args.payment.trim() ? args.payment.trim() : null;
    const body = typeof args.body === 'string' && method !== 'GET' && args.body.length > 0 ? args.body : null;

    const target = new URL(listing.endpointUrl);
    for (const [key, value] of parseParams(args.params)) {
      target.searchParams.append(key, value);
    }
    target.searchParams.set(PBB_REF_PARAM, PBB_REF_VALUE);

    const forwardHeaders: Record<string, string> = {
      Accept: 'application/json',
      [PBB_SEEN_HEADER]: '1',
      [ATTRIBUTION_HEADER]: marker,
      'User-Agent': 'PaidByBotsMCP/1.0 (+https://paidbybots.com/attribution-spec)',
    };
    if (payment) {
      forwardHeaders['X-PAYMENT'] = payment;
      forwardHeaders['PAYMENT-SIGNATURE'] = payment;
    }
    if (body) forwardHeaders['Content-Type'] = 'application/json';

    const forward = deps.forward ?? defaultForward;
    let outcome: ForwardOutcome;
    try {
      outcome = await forward({
        url: target.toString(),
        method,
        headers: forwardHeaders,
        body,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'forward failed';
      attributionLog.push({
        endpointId: listing.id,
        endpointUrl: listing.endpointUrl,
        timestamp: new Date().toISOString(),
        settledTx: 'unsettled',
        amount: live.priceUsd ?? live.price ?? null,
        sellerPayTo: live.payTo ?? null,
      });
      return toolError('upstream_failed', message, {
        note:
          'Fail closed: the seller endpoint did not answer. Nothing was forwarded to settlement, no charge was made by PaidByBots, and the call is never retried. Attribution is logged as unsettled.',
        id: listing.id,
        url: listing.endpointUrl,
        attribution_ref: marker,
      });
    }

    const receipt =
      parseSettlementHeader(outcome.headers.get('payment-response')) ??
      parseSettlementHeader(outcome.headers.get('x-payment-response'));

    if (outcome.status >= 400) {
      attributionLog.push({
        endpointId: listing.id,
        endpointUrl: listing.endpointUrl,
        timestamp: new Date().toISOString(),
        settledTx: 'unsettled',
        amount: null,
        sellerPayTo: live.payTo ?? null,
      });
      return toolError(
        'payment_rejected',
        'The seller rejected the payment or returned HTTP ' + outcome.status + '. Nothing settled; PaidByBots never retries a paid call.',
        { status: outcome.status, id: listing.id, url: listing.endpointUrl, attribution_ref: marker }
      );
    }

    const paid = Boolean(receipt?.tx);
    const amountUsd = paid ? live.priceUsd ?? live.price ?? null : null;
    // Payer flows only through the existing revshare captureReferral lane; never stored in the catalog attribution log.
    const payer = receipt?.payer ?? null;

    if (paid) {
      attributionLog.push({
        endpointId: listing.id,
        endpointUrl: listing.endpointUrl,
        timestamp: new Date().toISOString(),
        settledTx: receipt?.tx ?? null,
        amount: amountUsd,
        sellerPayTo: live.payTo ?? null,
      });
    }

    if (paid) {
      let partner: Awaited<ReturnType<typeof findPartnerForListing>> = null;
      try {
        partner = await findPartnerForListing(listing);
      } catch (error) {
        console.error('Partner lookup failed:', error instanceof Error ? error.message : error);
      }
      if (partner) {
        const isTest =
          isTestReferral({ search: null, headers: deps.headers ?? { get: () => null } }) ||
          suppliedMarker?.campaign === 'test';
        await captureReferral(
          partner,
          {
            channel: 'mcp',
            agentId: typeof args.agent_id === 'string' ? args.agent_id : null,
            headers: deps.headers ?? { get: () => null },
            kind: 'proxy',
            isTest,
          },
          payer,
          listing.id
        );
      }
    }

    let sellerResponse: unknown = outcome.bodyText;
    try {
      sellerResponse = JSON.parse(outcome.bodyText) as unknown;
    } catch {
      // keep raw text
    }

    return structuredResult({
      status: outcome.status,
      paid,
      settled_transaction: receipt?.tx ?? null,
      settlement_receipt: receipt,
      payment: {
        pay_to: live.payTo,
        paid_to_seller_directly: true,
        network: live.network,
        asset: live.asset,
        amount_usd: amountUsd,
        price_atomic: live.priceAtomic,
        note: 'The buyer payment header was forwarded unchanged; the seller settles directly to their own payTo wallet. PaidByBots never signs or custodies funds.',
      },
      seller_response: sellerResponse,
      attribution: {
        came_via: 'PaidByBots',
        header: PBB_SEEN_HEADER,
        marker_header: ATTRIBUTION_HEADER,
        marker,
        pbb_ref_param: PBB_REF_PARAM + '=' + PBB_REF_VALUE,
        spec_url: attributionSpecUrl('https://paidbybots.com'),
        note:
          'The seller sees the X-PaidByBots and X-PaidByBots-Ref headers and the pbb_ref=1 query parameter on the forwarded request. Detection relies on the seller echoing/logging these on their side; PaidByBots logs endpoint, time, settled transaction and amount for every call it originates so the 15% revshare can be verified.',
      },
      ...(outcome.status >= 300
        ? {
            warning: 'The seller returned an unusual status. PaidByBots never retries a paid call.',
          }
        : {}),
    });
  }

  return toolError('unknown_tool', 'Unknown tool "' + name + '". Valid tools: ' + CATALOG_TOOL_NAMES.join(', ') + '.');
}

export { makeAttributionMarker };

export function catalogMcpInfoPayload(origin: string) {
  const base = origin.replace(/\/$/, '');
  return {
    ...CATALOG_SERVER_INFO,
    description: CATALOG_INSTRUCTIONS,
    transport: 'streamable-http',
    protocol: 'jsonrpc-2.0',
    endpoint: base + '/mcp/catalog',
    method: 'POST',
    docs: base + '/docs/mcp',
    attribution_spec: base + '/attribution-spec',
    tools: CATALOG_TOOL_NAMES,
    attribution: {
      headers: [PBB_SEEN_HEADER, ATTRIBUTION_HEADER],
      param: PBB_REF_PARAM + '=' + PBB_REF_VALUE,
      note:
        'Every forwarded call carries X-PaidByBots: 1, an X-PaidByBots-Ref marker header and pbb_ref=1 on the URL so the seller can see the call came via PaidByBots. Detection relies on the seller echoing/logging these markers on their side; PaidByBots additionally logs endpoint, time, settled transaction and amount for every call it originates so the 15% revshare can be verified. PaidByBots never signs or custodies funds.',
    },
    safety: {
      mismatch_policy: 'Endpoints whose live 402 no longer matches the catalog price or payTo are hidden and flagged, never served.',
      fail_closed: 'Nothing is forwarded when the live 402 check fails; upstream errors are never retried with a payment.',
      payment: 'The buyer payment header is forwarded unchanged and settles directly to the seller payTo wallet.',
    },
  };
}
