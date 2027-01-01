import { checkReportFromProbe, explainCheck, type CheckDiscovery, type SavedCheckReport } from '@/lib/check-report';
import { decimalToAtomic } from '@/lib/payment-display';
import type { ProbeResult } from '@/lib/x402-probe';
import { HOLD_MESSAGE, normalizePayTo, type PayToCheckVerdict } from '@/lib/payto-guard';
import { normalizePayToChangeable, type PayToHistoryEntry } from '@/lib/payto-portability';
import { discoveryAttribution } from '@/lib/attribution-spec';

export const FAST_TRACK_PRICE_USD = '0.25';
export const FAST_TRACK_AMOUNT = '250000';
export const FAST_TRACK_ASSET = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const FAST_TRACK_NETWORK = 'eip155:8453';
export const FAST_TRACK_PAY_TO = '0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2';
export const FAST_TRACK_SCHEME = 'exact';
export const FAST_TRACK_TALLY_ID = 'aggregate';

export const FAST_TRACK_DESCRIPTION =
  'Paid fast-track gets an immediate probe, an immediate listing if it passes, and the full /check diagnosis report saved on the listing. A failing endpoint is not listed and the payment is not refunded.';

export type FastTrackRequirements = {
  scheme: string;
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: { name: string; version: string; paymentFlow: 'upfront' };
};

export type FastTrackChallenge = {
  x402Version: 2;
  error: string;
  resource: {
    url: string;
    description: string;
    mimeType: string;
    serviceName: string;
  };
  accepts: [FastTrackRequirements];
  extensions: {
    bazaar: {
      info: {
        input: { type: 'http'; method: 'POST'; bodyType: 'json'; body: { endpointUrl: string } };
        output: { type: 'json' };
      };
    };
  };
};

export type SettlementResult = {
  success: boolean;
  errorReason: string | null;
  transaction: string;
  network: string;
};

export type FastTrackOutcome = 'listed' | 'rejected';

export type ListingInsert = {
  endpointUrl: string;
  name: string | null;
  description: string | null;
  category: string | null;
  priceUsd: string;
  priceAtomic: string;
  asset: string;
  network: string;
  payTo: string;
  scheme: string;
  x402Version: string;
  method: string;
  source: 'seller_submission';
  sourceLicense: 'Public';
  operatorType: 'third_party';
  verified402: true;
  lastCheckedAt: Date;
  checkStatus: 'valid';
  checkMessage: string;
  checkReport: SavedCheckReport;
  hasOpenapi: boolean;
  hasWellKnownX402: boolean;
  sponsored: false;
  featuredPaidTx: null;
  // PayTo portability: history starts at the pre-listing probe; the seller
  // INFO answer is stored only and never blocks or warns.
  payToStableSince?: Date | null;
  listingPayToHistory?: PayToHistoryEntry[];
  payToChangeable?: string | null;
};

export type FastTrackUpdate = {
  name?: string;
  description?: string;
  category?: string;
  priceUsd?: string;
  priceAtomic?: string;
  asset?: string;
  network?: string;
  payTo?: string;
  scheme?: string;
  x402Version?: string;
  method?: string;
  verified402: boolean;
  lastCheckedAt: Date;
  checkStatus: string;
  checkMessage: string;
  checkReport: SavedCheckReport;
  hasOpenapi: boolean;
  hasWellKnownX402: boolean;
  payToChangeable?: string | null;
};

type CreatedListing = { id: string; endpointUrl: string; verified402: boolean; sponsored: boolean };

const EMPTY_DISCOVERY: CheckDiscovery = { wellKnownX402: false, openapi: false, apiCatalog: false };

export type FastTrackDeps = {
  findListing: (endpointUrl: string) => Promise<{ id: string; verified402: boolean } | null>;
  createListing: (data: ListingInsert) => Promise<CreatedListing>;
  updateListing: (id: string, data: FastTrackUpdate) => Promise<CreatedListing>;
  probe: (endpointUrl: string) => Promise<ProbeResult>;
  discover?: (endpointUrl: string) => Promise<CheckDiscovery>;
  settle: (payload: unknown, requirements: FastTrackRequirements) => Promise<SettlementResult>;
  record: (outcome: FastTrackOutcome) => Promise<void>;
  /** Optional pre-listing payTo safety check (lib/payto-guard.ts). A 'hold' verdict stops the listing. */
  checkPayTo?: (payTo: string | null | undefined) => Promise<PayToCheckVerdict>;
  now?: () => Date;
  resourceUrl?: string;
};

export function facilitatorUrl(): string {
  return (process.env.X402_FACILITATOR_URL || 'https://facilitator.payai.network').replace(/\/$/, '');
}

export function fastTrackRequirements(): FastTrackRequirements {
  return {
    scheme: FAST_TRACK_SCHEME,
    network: FAST_TRACK_NETWORK,
    amount: FAST_TRACK_AMOUNT,
    asset: FAST_TRACK_ASSET,
    payTo: FAST_TRACK_PAY_TO,
    maxTimeoutSeconds: 120,
    extra: {
      name: 'USD Coin',
      version: '2',
      paymentFlow: 'upfront',
    },
  };
}

export function fastTrackChallenge(resourceUrl: string): FastTrackChallenge {
  return {
    x402Version: 2,
    error: 'Payment required',
    resource: {
      url: resourceUrl,
      description: FAST_TRACK_DESCRIPTION,
      mimeType: 'application/json',
      serviceName: 'PaidByBots fast-track listing',
    },
    accepts: [fastTrackRequirements()],
    extensions: {
      bazaar: {
        info: {
          input: {
            type: 'http',
            method: 'POST',
            bodyType: 'json',
            body: { endpointUrl: 'https://api.example.com/paid' },
          },
          output: { type: 'json' },
        },
      },
    },
  };
}

export function encodePaymentRequired(challenge: FastTrackChallenge): string {
  return Buffer.from(JSON.stringify(challenge), 'utf8').toString('base64');
}

export function fastTrackWellKnownResource(origin: string) {
  return {
    url: `${origin}/api/submit/fast-track`,
    method: 'POST',
    price: FAST_TRACK_PRICE_USD,
    asset: 'USDC',
    network: FAST_TRACK_NETWORK,
    payTo: FAST_TRACK_PAY_TO,
    description: FAST_TRACK_DESCRIPTION,
  };
}

export function fastTrackDiscoveryItem(origin: string) {
  return {
    resource: `${origin}/api/submit/fast-track`,
    type: 'post',
    x402Version: 2,
    description: FAST_TRACK_DESCRIPTION,
    accepts: [
      {
        scheme: FAST_TRACK_SCHEME,
        network: FAST_TRACK_NETWORK,
        amount: FAST_TRACK_AMOUNT,
        asset: FAST_TRACK_ASSET,
        payTo: FAST_TRACK_PAY_TO,
      },
    ],
    operator_type: 'first_party',
    listing_kind: 'x402' as const,
    payable: true,
    paid_mcp: false,
    quality: {
      verified_402: true,
      last_checked: null,
      price_matches_listing: true,
      price_stable_since: null,
    },
    sponsored: undefined,
    attribution: discoveryAttribution(origin),
    extensions: {
      bazaar: {
        source: 'paidbybots',
        service: 'fast-track',
      },
    },
  };
}

export function fastTrackMatchesQuery(query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle.length < 4) return false;
  return 'fast-track paidbybots review speed'.includes(needle);
}

export function fastTrackAllowedByFilter(network: string | null, asset: string | null): boolean {
  if (network && network.toLowerCase() !== FAST_TRACK_NETWORK) return false;
  if (!asset) return true;
  const value = asset.toLowerCase();
  return value === 'usdc' || value === FAST_TRACK_ASSET.toLowerCase();
}

export function decodePaymentPayload(header: string): unknown | null {
  try {
    const parsed = JSON.parse(Buffer.from(header, 'base64').toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function paymentSignatureHeader(headers: { get(name: string): string | null }): string | null {
  return headers.get('payment-signature') || headers.get('x-payment');
}

export function settlementResponseHeader(result: SettlementResult): string {
  return Buffer.from(
    JSON.stringify({
      success: result.success,
      transaction: result.transaction,
      network: result.network,
      errorReason: result.errorReason,
    }),
    'utf8'
  ).toString('base64');
}

export async function settleFastTrackPayment(
  payload: unknown,
  requirements: FastTrackRequirements,
  fetchImpl: typeof fetch = fetch
): Promise<SettlementResult> {
  try {
    const response = await fetchImpl(`${facilitatorUrl()}/settle`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        x402Version: 2,
        paymentPayload: payload,
        paymentRequirements: requirements,
      }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      success?: unknown;
      errorReason?: unknown;
      transaction?: unknown;
      network?: unknown;
    };
    return {
      success: response.ok && data.success === true,
      errorReason: typeof data.errorReason === 'string' ? data.errorReason : response.ok ? null : 'settlement_failed',
      transaction: typeof data.transaction === 'string' ? data.transaction : '',
      network: typeof data.network === 'string' ? data.network : requirements.network,
    };
  } catch {
    return { success: false, errorReason: 'settlement_unavailable', transaction: '', network: requirements.network };
  }
}

function sanitize(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, max);
  return cleaned || null;
}

function isPublicHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function atomicFromDecimal(price: string, asset: string, fallbackAtomic: string, network: string): string {
  return decimalToAtomic(price, asset, network) ?? fallbackAtomic;
}

export function listingFromProbe(
  endpointUrl: string,
  fields: { name: string | null; description: string | null; category: string | null; payToChangeable?: string | null },
  probe: ProbeResult,
  now: Date,
  report: SavedCheckReport
): ListingInsert | null {
  if (!probe.success || !probe.paymentRequirements) return null;
  const terms = probe.paymentRequirements;
  const livePayTo = normalizePayTo(terms.payTo);
  return {
    endpointUrl,
    name: fields.name,
    description: fields.description,
    category: fields.category,
    priceUsd: terms.price,
    priceAtomic: terms.priceAtomic || atomicFromDecimal(terms.price, terms.asset, terms.priceAtomic, terms.network),
    asset: terms.asset,
    network: terms.network,
    payTo: terms.payTo,
    scheme: 'exact',
    x402Version: probe.x402Version || 'v2',
    method: probe.methodUsed === 'mcp-jsonrpc' ? 'mcp-jsonrpc' : probe.methodUsed || 'GET',
    source: 'seller_submission',
    sourceLicense: 'Public',
    operatorType: 'third_party',
    verified402: true,
    lastCheckedAt: now,
    checkStatus: 'valid',
    checkMessage: report.diagnosis,
    checkReport: report,
    hasOpenapi: report.discovery.openapi,
    hasWellKnownX402: report.discovery.wellKnownX402,
    sponsored: false,
    featuredPaidTx: null,
    payToStableSince: now,
    ...(livePayTo
      ? { listingPayToHistory: [{ payTo: livePayTo, firstSeenAt: now.toISOString(), lastSeenAt: now.toISOString() }] }
      : {}),
    payToChangeable: fields.payToChangeable ?? null,
  };
}

function challengeResponse(resourceUrl: string, error: string, status = 402): Response {
  const challenge = fastTrackChallenge(resourceUrl);
  if (error !== 'Payment required') challenge.error = error;
  return Response.json(challenge, {
    status,
    headers: {
      'PAYMENT-REQUIRED': encodePaymentRequired(challenge),
      'CACHE-CONTROL': 'no-store',
      'ACCESS-CONTROL-ALLOW-ORIGIN': '*',
      'ACCESS-CONTROL-EXPOSE-HEADERS': 'PAYMENT-REQUIRED, PAYMENT-RESPONSE',
    },
  });
}

export function createFastTrackHandler(deps: FastTrackDeps) {
  return async function handleFastTrack(request: Request): Promise<Response> {
    const resourceUrl = deps.resourceUrl || new URL(request.url).href.split('?')[0];
    // x402 spec: the paywall comes first. A POST without payment always gets the
    // 402 challenge, even when the body is invalid; body validation happens after
    // the challenge so unpaid agents discover the price before any 4xx.
    const signature = paymentSignatureHeader(request.headers);
    if (!signature) return challengeResponse(resourceUrl, 'Payment required');
    const payload = decodePaymentPayload(signature);
    if (!payload) return challengeResponse(resourceUrl, 'PAYMENT-SIGNATURE is not valid base64 JSON');

    let raw: unknown = {};
    try {
      raw = await request.json();
    } catch {
      raw = {};
    }
    const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const endpointUrl = typeof body.endpointUrl === 'string' ? body.endpointUrl.trim() : '';
    if (!endpointUrl || !isPublicHttpUrl(endpointUrl) || endpointUrl.length > 500) {
      return Response.json({ error: 'A public http(s) endpoint URL is required' }, { status: 400 });
    }

    const existing = await deps.findListing(endpointUrl);
    if (existing?.verified402) {
      return Response.json(
        { error: 'This endpoint is already listed', listingId: existing.id },
        { status: 409 }
      );
    }

    const settlement = await deps.settle(payload, fastTrackRequirements());
    if (!settlement.success) {
      return challengeResponse(resourceUrl, settlement.errorReason || 'settlement_failed');
    }

    // OPTIONAL seller INFO answer (yes/no/unknown) to
    // PAYTO_CHANGEABLE_QUESTION. Stored on the listing only: it never blocks
    // a listing and is never shown as a warning.
    const payToChangeable = normalizePayToChangeable(body.payToChangeable);
    const fields = {
      name: sanitize(body.name, 200),
      description: sanitize(body.description, 1000),
      category: sanitize(body.category, 100),
      payToChangeable,
    };
    const probe = await deps.probe(endpointUrl);
    const paidHeaders = {
      'PAYMENT-RESPONSE': settlementResponseHeader(settlement),
      'CACHE-CONTROL': 'no-store',
    };
    const now = (deps.now ?? (() => new Date()))();
    const discovery = deps.discover ? await deps.discover(endpointUrl) : EMPTY_DISCOVERY;
    const report = checkReportFromProbe(endpointUrl, probe, discovery);

    if (!probe.success) {
      await deps.record('rejected');
      if (existing) {
        await deps.updateListing(existing.id, {
          verified402: false,
          lastCheckedAt: now,
          checkStatus: probe.status,
          checkMessage: report.diagnosis,
          checkReport: report,
          hasOpenapi: discovery.openapi,
          hasWellKnownX402: discovery.wellKnownX402,
        });
      }
      return Response.json(
        {
          paid: true,
          listed: false,
          refunded: false,
          diagnosis: report.diagnosis,
          report,
          probe: {
            status: probe.status,
            message: probe.message,
            failureClass: probe.failureClass ?? null,
            httpStatus: probe.httpStatus ?? null,
            method: probe.methodUsed ?? null,
          },
        },
        { status: 200, headers: paidHeaders }
      );
    }

    const data = listingFromProbe(endpointUrl, fields, probe, now, report);
    if (!data) {
      await deps.record('rejected');
      return Response.json(
        {
          paid: true,
          listed: false,
          refunded: false,
          diagnosis: report.diagnosis,
          report,
        },
        { status: 200, headers: paidHeaders }
      );
    }

    // Pre-listing payTo guard: the probe-discovered payment address must pass
    // the Base payTo safety check (holdlist, zero/burn, EIP-7702 delegation
    // allowlist, AFG takeover) before the listing goes live.
    const payToVerdict = deps.checkPayTo ? await deps.checkPayTo(data.payTo) : null;
    if (payToVerdict?.action === 'hold') {
      await deps.record('rejected');
      return Response.json(
        {
          paid: true,
          listed: false,
          refunded: false,
          diagnosis: HOLD_MESSAGE,
          hold: {
            reason: payToVerdict.holdReason ?? 'payto_guard',
            detail: payToVerdict.detail,
            exitCode: payToVerdict.exitCode,
          },
        },
        { status: 200, headers: paidHeaders }
      );
    }

    try {
      const listing = existing
        ? await deps.updateListing(existing.id, {
            ...(fields.name ? { name: fields.name } : {}),
            ...(fields.description ? { description: fields.description } : {}),
            ...(fields.category ? { category: fields.category } : {}),
            priceUsd: data.priceUsd,
            priceAtomic: data.priceAtomic,
            asset: data.asset,
            network: data.network,
            payTo: data.payTo,
            scheme: data.scheme,
            x402Version: data.x402Version,
            method: data.method,
            verified402: true,
            lastCheckedAt: data.lastCheckedAt,
            checkStatus: 'valid',
            checkMessage: data.checkMessage,
            checkReport: data.checkReport,
            hasOpenapi: data.hasOpenapi,
            hasWellKnownX402: data.hasWellKnownX402,
            ...(fields.payToChangeable ? { payToChangeable: fields.payToChangeable } : {}),
          })
        : await deps.createListing(data);
      await deps.record('listed');
      return Response.json(
        {
          paid: true,
          listed: true,
          refunded: false,
          listing: {
            id: listing.id,
            endpointUrl: listing.endpointUrl,
            verified402: listing.verified402,
            sponsored: listing.sponsored,
          },
        },
        { status: 200, headers: paidHeaders }
      );
    } catch (error) {
      console.error('Fast-track save failed:', error instanceof Error ? error.message : error);
      await deps.record('rejected');
      return Response.json(
        {
          paid: true,
          listed: false,
          refunded: false,
          diagnosis: 'Payment settled, but the directory could not save the listing. Use the contact page and include the time of the request.',
        },
        { status: 500, headers: paidHeaders }
      );
    }
  };
}


export function discoveryPageWindow(limit: number, offset: number, includeFastTrack: boolean) {
  const safeLimit = Math.max(1, Math.floor(limit) || 1);
  const safeOffset = Math.max(0, Math.floor(offset) || 0);
  if (!includeFastTrack) {
    return { limit: safeLimit, offset: safeOffset, dbLimit: safeLimit, dbOffset: safeOffset, includeFastTrack: false, totalDelta: 0 };
  }
  return {
    limit: safeLimit,
    offset: safeOffset,
    dbLimit: safeOffset === 0 ? Math.max(0, safeLimit - 1) : safeLimit,
    dbOffset: Math.max(0, safeOffset - 1),
    includeFastTrack: safeOffset === 0,
    totalDelta: 1,
  };
}
