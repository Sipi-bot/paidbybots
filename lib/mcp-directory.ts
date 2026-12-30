import { prisma } from '@/lib/db';
import { directoryOrderBy } from '@/lib/ranking';
import { listingKindOf, publicListingAnd } from '@/lib/listing-kind';
import { probeX402Endpoint, type ProbeResult } from '@/lib/x402-probe';
import { fullHealthReport, lookupDirectoryPresence, runSellerHealthReport } from '@/lib/health-report';
import { getPublicStats, type StatsDb } from '@/lib/stats';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';
import { siteOrigin } from '@/lib/discovery-docs';
import { isBscNetwork, isBscUsdcAsset } from '@/lib/payment-display';
import { visiblePayment } from '@/lib/source-attribution';
import type { Prisma } from '@prisma/client';

export const DIRECTORY_SERVER_INFO = {
  name: 'com.paidbybots/directory',
  title: 'PaidByBots x402 API directory',
  version: '1.0.0',
  websiteUrl: 'https://paidbybots.com',
} as const;

export const DIRECTORY_INSTRUCTIONS =
  'Discovery only and free. Search the PaidByBots directory of x402 APIs, read one listing, get an unpaid price quote, list recent changes, score a seller domain, and read directory totals. This server never signs, never forwards and never originates a payment, and it cannot call a paid API for you.';

const READ_ONLY_CLOSED = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const READ_ONLY_OPEN = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

const listingSummaryProperties = {
  name: { type: ['string', 'null'] },
  url: { type: 'string' },
  description: { type: ['string', 'null'] },
  price_usd: { type: ['string', 'null'] },
  asset: { type: ['string', 'null'] },
  networks: { type: 'array', items: { type: 'string' } },
  verified: { type: 'boolean' },
  verification_status: { type: ['string', 'null'] },
  last_checked: { type: ['string', 'null'] },
  operator_type: { type: 'string' },
} as const;

const DIRECTORY_TOOL_DEFINITIONS = [
  {
    name: 'search_apis',
    title: 'Search x402 APIs',
    description:
      'Search the PaidByBots directory of x402 APIs by keyword, category, network, asset, price or operator. Reads the catalog only and never contacts or pays a seller.',
    annotations: { title: 'Search x402 APIs', ...READ_ONLY_CLOSED },
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 200, description: 'Keyword matched against name, description and URL' },
        category: { type: 'string', maxLength: 100 },
        network: { type: 'string', maxLength: 100, description: 'CAIP-2 network, e.g. eip155:8453' },
        asset: { type: 'string', maxLength: 100, description: 'Asset symbol, e.g. USDC' },
        verified_only: { type: 'boolean', default: true, description: 'Only listings that returned a valid HTTP 402 (default true)' },
        max_price_usd: { type: 'number', minimum: 0, description: 'Maximum listed price in USD' },
        operator_type: { type: 'string', enum: ['first_party', 'third_party'] },
        limit: { type: 'integer', minimum: 1, maximum: 25, default: 10 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        found: { type: 'integer' },
        verified_only: { type: 'boolean' },
        apis: {
          type: 'array',
          items: { type: 'object', properties: listingSummaryProperties, required: ['url', 'networks', 'verified', 'operator_type'] },
        },
      },
      required: ['found', 'apis'],
    },
  },
  {
    name: 'get_api',
    title: 'Get one x402 API listing',
    description:
      'Get one directory listing in full by its URL: price, networks, verification status, last check, and seller website, docs, terms and privacy links when present. Catalog read only.',
    annotations: { title: 'Get one x402 API listing', ...READ_ONLY_CLOSED },
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', minLength: 1, maxLength: 2048, description: 'The listing endpoint URL' } },
      required: ['url'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        ...listingSummaryProperties,
        id: { type: 'string' },
        price_atomic: { type: ['string', 'null'] },
        pay_to: { type: ['string', 'null'] },
        category: { type: ['string', 'null'] },
        method: { type: ['string', 'null'] },
        seller: { type: 'object' },
      },
      required: ['url', 'networks', 'verified'],
    },
  },
  {
    name: 'get_quote',
    title: 'Get an unpaid price quote',
    description:
      'Make one unpaid probe of a listed endpoint (HTTP 402, or an MCP JSON-RPC x402 challenge) and return the status, x402 version, and decoded payment options with the price as a decimal, asset, network and payTo, plus the raw challenge: the original PAYMENT-REQUIRED header, or the original challenge body when no header was sent, sanitized and capped at 4 KB. Never sends a payment header. Private and local hosts are refused.',
    annotations: { title: 'Get an unpaid price quote', ...READ_ONLY_OPEN },
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', minLength: 1, maxLength: 2048, description: 'The listing endpoint URL' } },
      required: ['url'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        paid: { type: 'boolean' },
        quote_available: { type: 'boolean' },
        status: { type: 'string' },
        http_status: { type: ['integer', 'null'] },
        x402_version: { type: ['string', 'null'] },
        message: { type: 'string' },
        accepts: { type: 'array', items: { type: 'object' } },
        raw_challenge: {
          type: ['object', 'null'],
          properties: {
            payment_required: { type: ['string', 'null'] },
            body: { type: ['string', 'null'] },
            truncated: { type: 'boolean' },
          },
        },
      },
      required: ['url', 'paid', 'quote_available', 'status', 'accepts'],
    },
  },
  {
    name: 'list_recent_changes',
    title: 'List recent listing changes',
    description: 'List directory listings updated in the last N days (default 7, max 30). Catalog read only.',
    annotations: { title: 'List recent listing changes', ...READ_ONLY_CLOSED },
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 30, default: 7 },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        period_days: { type: 'integer' },
        changes: { type: 'array', items: { type: 'object' } },
      },
      required: ['period_days', 'changes'],
    },
  },
  {
    name: 'seller_health',
    title: 'Seller x402 health report',
    description: 'Unpaid 0-100 x402 health report for a seller domain, with checks and prioritised fixes. Probes the seller without paying.',
    annotations: { title: 'Seller x402 health report', ...READ_ONLY_OPEN },
    inputSchema: {
      type: 'object',
      properties: { domain: { type: 'string', minLength: 1, maxLength: 253, description: 'Seller domain, for example api.example.com' } },
      required: ['domain'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        paid: { type: 'boolean' },
        score: { type: 'number' },
        checks: {},
        fixes: { type: 'array' },
      },
    },
  },
  {
    name: 'directory_stats',
    title: 'Directory totals',
    description: 'Directory totals as shown on https://paidbybots.com/stats, with generatedAt. Catalog read only.',
    annotations: { title: 'Directory totals', ...READ_ONLY_CLOSED },
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        generatedAt: { type: 'string' },
        listings: { type: 'object' },
      },
      required: ['generatedAt', 'listings'],
    },
  },
] as const;

/** MCP clients may validate structuredContent even for tool errors, so each schema accepts the error shape. */
export const DIRECTORY_TOOLS = DIRECTORY_TOOL_DEFINITIONS.map((tool) => {
  const schema = tool.outputSchema as {
    type: 'object';
    properties?: Record<string, unknown>;
    required?: readonly string[];
  };
  const required = schema.required ?? [];
  return {
    ...tool,
    outputSchema: {
      type: 'object' as const,
      properties: { ...(schema.properties ?? {}), error: { type: 'string' } },
      anyOf: [
        { required: [...required] },
        { required: ['error'], properties: { error: { type: 'string' } } },
      ],
    },
  };
});

export const DIRECTORY_TOOL_NAMES: string[] = DIRECTORY_TOOLS.map((tool) => tool.name);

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

function toolError(message: string, extra: Record<string, unknown> = {}): ToolResult {
  return structuredResult({ error: message, ...extra }, true);
}

function quoteError(message: string, extra: Record<string, unknown> = {}): ToolResult {
  return toolError(message, {
    url: '',
    paid: false,
    quote_available: false,
    status: 'error',
    http_status: null,
    x402_version: null,
    accepts: [],
    raw_challenge: null,
    ...extra,
  });
}

type PropSpec = {
  type?: string | readonly string[];
  enum?: readonly string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
};

/** Returns an error message naming the field, or null when args are valid. */
export function validateArgs(toolName: string, args: Record<string, unknown>): string | null {
  const tool = DIRECTORY_TOOLS.find((item) => item.name === toolName);
  if (!tool) return null;
  const schema = tool.inputSchema as { properties?: Record<string, PropSpec>; required?: readonly string[] };
  const props = schema.properties ?? {};
  for (const key of Object.keys(args)) {
    if (!(key in props)) {
      const allowed = Object.keys(props);
      return 'Unknown argument "' + key + '" for ' + toolName + '. Allowed: ' + (allowed.length ? allowed.join(', ') : 'none') + '.';
    }
  }
  for (const key of schema.required ?? []) {
    if (args[key] === undefined || args[key] === null) return 'Missing required argument "' + key + '" for ' + toolName + '.';
  }
  for (const [key, value] of Object.entries(args)) {
    if (value === undefined || value === null) continue;
    const spec = props[key];
    const types = Array.isArray(spec.type) ? spec.type : spec.type ? [spec.type] : [];
    if (types.includes('string')) {
      if (typeof value !== 'string') return 'Argument "' + key + '" must be a string.';
      if (spec.minLength !== undefined && value.trim().length < spec.minLength) return 'Argument "' + key + '" must not be empty.';
      if (spec.maxLength !== undefined && value.length > spec.maxLength) return 'Argument "' + key + '" must be at most ' + spec.maxLength + ' characters.';
      if (spec.enum && !spec.enum.includes(value)) return 'Argument "' + key + '" must be one of: ' + spec.enum.join(', ') + '.';
    } else if (types.includes('boolean')) {
      if (typeof value !== 'boolean') return 'Argument "' + key + '" must be a boolean.';
    } else if (types.includes('integer') || types.includes('number')) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'Argument "' + key + '" must be a number.';
      if (types.includes('integer') && !Number.isInteger(value)) return 'Argument "' + key + '" must be an integer.';
      if (spec.minimum !== undefined && value < spec.minimum) return 'Argument "' + key + '" must be at least ' + spec.minimum + '.';
      if (spec.maximum !== undefined && value > spec.maximum) return 'Argument "' + key + '" must be at most ' + spec.maximum + '.';
    }
  }
  return null;
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function oneLine(value: string | null | undefined): string | null {
  if (!value) return null;
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > 200 ? flat.slice(0, 197) + '...' : flat;
}

type ListingRow = {
  priceAtomic: string | null;
  payTo: string | null;
  endpointUrl: string;
  name: string | null;
  description: string | null;
  priceUsd: string | null;
  asset: string | null;
  network: string | null;
  verified402: boolean;
  checkStatus: string | null;
  lastCheckedAt: Date | null;
  operatorType: string;
};

function catalogPrice(listing: ListingRow): { price_usd: string | null; asset: string | null } {
  // BSC USDC uses 18 decimals. Normalize BSC rows, including ones stored before this fix.
  if (isBscNetwork(listing.network) || isBscUsdcAsset(listing.asset)) {
    const visible = visiblePayment(listing);
    return { price_usd: visible.price, asset: visible.asset ?? listing.asset };
  }
  return { price_usd: listing.priceUsd, asset: listing.asset };
}

function summary(listing: ListingRow) {
  return {
    name: listing.name,
    url: listing.endpointUrl,
    description: oneLine(listing.description),
    ...catalogPrice(listing),
    networks: listing.network ? [listing.network] : [],
    verified: listing.verified402,
    verification_status: listing.checkStatus,
    last_checked: iso(listing.lastCheckedAt),
    operator_type: listing.operatorType,
  };
}

function priceNumber(value: string | null): number | null {
  if (value === null || value === undefined || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function findListing(url: string) {
  const candidates = [url];
  const trimmed = url.replace(/\/+$/, '');
  if (trimmed && trimmed !== url) candidates.push(trimmed);
  if (trimmed) candidates.push(trimmed + '/');
  for (const candidate of [...new Set(candidates)]) {
    const listing = await prisma.listing.findUnique({ where: { endpointUrl: candidate } });
    if (listing) return listing;
  }
  return null;
}

export type DirectoryDeps = {
  probe?: (url: string) => Promise<ProbeResult>;
};

export async function callDirectoryTool(
  name: string,
  args: Record<string, unknown>,
  deps: DirectoryDeps = {}
): Promise<ToolResult> {
  const invalid = validateArgs(name, args);
  if (invalid) {
    if (name === 'get_quote') return quoteError(invalid, { url: typeof args.url === 'string' ? args.url : '' });
    return toolError(invalid);
  }

  if (name === 'search_apis') {
    const verifiedOnly = args.verified_only === undefined ? true : args.verified_only === true;
    const filters: Prisma.ListingWhereInput[] = [];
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
    if (typeof args.network === 'string' && args.network.trim()) filters.push({ network: args.network.trim().toLowerCase() });
    if (typeof args.asset === 'string' && args.asset.trim()) filters.push({ asset: { equals: args.asset.trim(), mode: 'insensitive' } });
    if (args.operator_type === 'first_party' || args.operator_type === 'third_party') filters.push({ operatorType: args.operator_type });
    const base: Prisma.ListingWhereInput = verifiedOnly ? publicListingAnd(...filters) : filters.length ? { AND: filters } : {};
    const limit = typeof args.limit === 'number' ? args.limit : 10;
    const maxPrice = typeof args.max_price_usd === 'number' ? args.max_price_usd : null;
    const rows = await prisma.listing.findMany({
      where: base,
      take: maxPrice === null ? limit : 500,
      orderBy: directoryOrderBy(),
    });
    const filtered =
      maxPrice === null
        ? rows
        : rows.filter((row) => {
            const price = priceNumber(catalogPrice(row).price_usd);
            return price !== null && price <= maxPrice;
          });
    const picked = filtered.slice(0, limit);
    return structuredResult({ found: picked.length, verified_only: verifiedOnly, apis: picked.map(summary) });
  }

  if (name === 'get_api') {
    const url = String(args.url).trim();
    const listing = await findListing(url);
    if (!listing) return toolError('No listing for URL ' + url + '. Use search_apis.');
    return structuredResult({
      ...summary(listing),
      id: listing.id,
      description: listing.description,
      price_atomic: listing.priceAtomic,
      pay_to: listing.payTo,
      category: listing.category,
      method: listing.method,
      listing_kind: listingKindOf(listing.listingKind),
      x402_version: listing.x402Version,
      seller: {
        website: listing.sellerWebsite,
        docs_url: listing.sourceUrl,
        terms_url: listing.termsUrl,
        privacy_url: listing.privacyUrl,
        contact: listing.sellerContact,
      },
      updated_at: iso(listing.updatedAt),
    });
  }

  if (name === 'get_quote') {
    const url = String(args.url).trim();
    if (isPrivateOrLocalUrl(url)) {
      return quoteError('Refused: ' + url + ' targets a private or local host.', { url, paid: false });
    }
    const listing = await findListing(url);
    if (!listing) return quoteError('No listing for URL ' + url + '. Use search_apis.', { url, paid: false });
    const probe = deps.probe ?? ((target: string) => probeX402Endpoint(target));
    let result: ProbeResult;
    try {
      result = await probe(listing.endpointUrl);
    } catch (error) {
      return quoteError(
        'The endpoint did not answer: ' + (error instanceof Error ? error.message : 'probe failed') + '. No price is quoted.',
        { url: listing.endpointUrl, paid: false }
      );
    }
    if (result.failureClass === 'private_url') {
      return quoteError('Refused: ' + listing.endpointUrl + ' targets a private or local host.', { url: listing.endpointUrl, paid: false });
    }
    if (result.status === 'error') {
      const reason = /timeout/i.test(result.message)
        ? 'The endpoint did not answer within 10 seconds'
        : 'The endpoint did not answer (' + result.message + ')';
      return quoteError(reason + '. No price is quoted.', { url: listing.endpointUrl, paid: false, status: result.status });
    }
    const accepts = (result.options ?? []).map((option) => ({
      price: option.price,
      price_atomic: option.priceAtomic,
      asset: option.asset,
      network: option.network,
      pay_to: option.payTo,
      family: option.family,
      testnet: option.testnet,
    }));
    const quoteAvailable = accepts.length > 0 && (result.success || result.status === 'solana' || result.status === 'testnet');
    return structuredResult(
      {
        url: listing.endpointUrl,
        paid: false,
        quote_available: quoteAvailable,
        status: result.status,
        http_status: result.httpStatus ?? null,
        x402_version: result.x402Version ?? null,
        message: result.message,
        method_used: result.methodUsed ?? null,
        accepts,
        raw_challenge: result.rawChallenge ?? null,
      },
      !quoteAvailable
    );
  }

  if (name === 'list_recent_changes') {
    const days = typeof args.days === 'number' ? args.days : 7;
    const limit = typeof args.limit === 'number' ? args.limit : 20;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const changes = await prisma.listing.findMany({
      where: publicListingAnd({ updatedAt: { gte: since } }),
      orderBy: { updatedAt: 'desc' },
      take: limit,
    });
    return structuredResult({
      period_days: days,
      changes: changes.map((listing) => ({
        ...summary(listing),
        updated_at: iso(listing.updatedAt),
      })),
    });
  }

  if (name === 'seller_health') {
    const domain = String(args.domain).trim();
    const directory = await lookupDirectoryPresence(prisma, domain);
    const result = await runSellerHealthReport(domain, { directory, origin: siteOrigin() });
    if (!result.ok) return toolError(result.error, { domain, paid: false });
    return structuredResult({ paid: false, ...(fullHealthReport(result.report) as unknown as Record<string, unknown>) });
  }

  if (name === 'directory_stats') {
    const stats = await getPublicStats(prisma as unknown as StatsDb);
    return structuredResult(stats as unknown as Record<string, unknown>);
  }

  return toolError('Unknown tool "' + name + '". Valid tools: ' + DIRECTORY_TOOL_NAMES.join(', ') + '.');
}
