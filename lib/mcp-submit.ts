import { prisma } from '@/lib/db';
import { isPublicListing, publicListingWhere } from '@/lib/listing-kind';
import { queuedListingData } from '@/lib/free-submit';
import { queueEstimateSentence, queueWait, sellerSubmissionProbeQueueWhere } from '@/lib/probe-queue';
import { recheckConfig } from '@/lib/recheck';
import {
  createClaimToken,
  performDnsClaim,
  performSignatureClaim,
  performWellKnownClaim,
  type ClaimDb,
} from '@/lib/claim-handlers';
import type { ResolveTxt } from '@/lib/claim';
import { domainBadgeStatus, domainFromEndpoint, listingBadgeSnippet } from '@/lib/domain-badge';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';
import { siteOrigin } from '@/lib/discovery-docs';
import { getPublicStats, type StatsDb } from '@/lib/stats';

export const SUBMIT_SERVER_INFO = {
  name: 'com.paidbybots/listing',
  title: 'PaidByBots listing submission',
  version: '1.0.0',
  websiteUrl: 'https://paidbybots.com',
} as const;

export const SUBMIT_INSTRUCTIONS =
  'Submit and manage a PaidByBots listing for an AI agent or its maker. submit_listing queues a free draft listing for the standard probe; listing_status reads the draft/queued/verified/live state and the probe queue position; verify_ownership generates a claim token and checks a well-known file, DNS TXT or EIP-191 signature proof, mirroring the paidbybots.com claim flow; get_badge and check_badge handle the Listed-on-PaidByBots badge; get_catalog_stats reads directory totals. This server never signs, never forwards and never originates a payment.';

const READ_ONLY_CLOSED = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const WRITE_CLOSED = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

const CLAIM_METHODS = ['well_known_file', 'dns_txt', 'eip191_signature'] as const;

const targetRef = {
  id: { type: 'string', maxLength: 64, description: 'Listing id returned by submit_listing' },
  website_url: { type: 'string', maxLength: 500, description: 'The submitted website URL' },
} as const;

const listingStateProperties = {
  id: { type: 'string' },
  url: { type: 'string' },
  state: { type: 'string', enum: ['draft', 'queued', 'verified', 'live', 'live_free'] },
  verified: { type: 'boolean' },
  claimed: { type: 'boolean' },
  claim_method: { type: ['string', 'null'] },
  week: { type: 'string' },
  queue: { type: 'object' },
} as const;

function submitTool(name: string, title: string, description: string, annotations: Record<string, unknown>, inputSchema: Record<string, unknown>, resultProperties: Record<string, unknown>, required: string[] = []) {
  return {
    name,
    title,
    description,
    annotations: { title, ...annotations },
    inputSchema: { type: 'object', properties: inputSchema, required, additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: { ...resultProperties, error: { type: 'string' } },
      anyOf: [{ required }, { required: ['error'], properties: { error: { type: 'string' } } }],
    },
  };
}

export const SUBMIT_TOOLS = [
  submitTool(
    'submit_listing',
    'Submit a listing',
    'Create a free draft PaidByBots listing for a website or API. The listing joins the same probe queue as paidbybots.com/submit; the endpoint is then probed for HTTP 402 (or MCP JSON-RPC) automatically. Never pays anything.',
    WRITE_CLOSED,
    {
      name: { type: 'string', minLength: 1, maxLength: 200, description: 'Product or API name' },
      website_url: { type: 'string', minLength: 1, maxLength: 500, description: 'Public http(s) URL of the endpoint or website' },
      tagline: { type: 'string', maxLength: 200, description: 'One-line tagline' },
      description: { type: 'string', maxLength: 1000, description: 'What the product does' },
      categories: {
        type: 'array',
        minItems: 1,
        maxItems: 5,
        items: { type: 'string', maxLength: 100 },
        description: 'Category labels; the first one is stored as the listing category',
      },
      pricing: { type: 'string', maxLength: 100, description: 'Pricing note, e.g. "free", "$0.01 per call"' },
      maker_name: { type: 'string', maxLength: 200, description: 'Maker or company name' },
      maker_email: { type: 'string', maxLength: 200, description: 'Contact email, used for the ownership claim' },
    },
    {
      queued: { type: 'boolean' },
      listed: { type: 'boolean' },
      id: { type: 'string' },
      url: { type: 'string' },
      verification_required: { type: 'string' },
      queue: { type: 'object' },
    },
    ['name', 'website_url', 'categories']
  ),
  submitTool(
    'listing_status',
    'Listing status',
    'Read one listing state by id or website_url: draft, queued, verified or live, the launch week it was submitted in, the probe queue position, and the ownership claim status. Catalog read only.',
    READ_ONLY_CLOSED,
    { ...targetRef },
    listingStateProperties,
    []
  ),
  submitTool(
    'verify_ownership',
    'Verify ownership',
    'Mirror of the paidbybots.com claim flow. Without a token: generates a claim token and returns well-known/DNS/signature instructions. With a token: checks a well-known file, DNS TXT record, or EIP-191 signature over the listing payTo and marks the listing claimed. meta_tag and email_link are not supported; use the supported proof methods.',
    WRITE_CLOSED,
    {
      ...targetRef,
      method: { type: 'string', enum: CLAIM_METHODS as unknown as string[], description: 'Proof method' },
      token: { type: 'string', maxLength: 128, description: 'Claim token from a previous call; omit to generate one' },
      signature: { type: 'string', maxLength: 256, description: '0x-prefixed EIP-191 signature (eip191_signature only)' },
      email: { type: 'string', maxLength: 200, description: 'Optional contact email recorded with the claim' },
    },
    {
      verified: { type: 'boolean' },
      token: { type: ['string', 'null'] },
      claimed: { type: 'boolean' },
      claim_method: { type: ['string', 'null'] },
      instructions: { type: 'object' },
    },
    ['method']
  ),
  submitTool(
    'get_badge',
    'Get badge snippet',
    'Return the Listed-on-PaidByBots badge HTML snippet for a listing or domain. Read only.',
    READ_ONLY_CLOSED,
    { ...targetRef },
    {
      domain: { type: 'string' },
      status: { type: 'string', enum: ['verified', 'listed', 'unlisted'] },
      badge_url: { type: 'string' },
      snippet: { type: 'string' },
    },
    []
  ),
  submitTool(
    'check_badge',
    'Check badge presence',
    'Fetch the submitted website once, server-side, and report whether the PaidByBots badge image or listing link is present in the HTML. Private and local hosts are refused.',
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    {
      website_url: { type: 'string', minLength: 1, maxLength: 500, description: 'Website URL to scan for the badge' },
    },
    {
      url: { type: 'string' },
      found: { type: 'boolean' },
      markers_checked: { type: 'array', items: { type: 'string' } },
      hint: { type: 'string' },
    },
    ['website_url']
  ),
  submitTool(
    'get_catalog_stats',
    'Catalog stats',
    'Directory totals as shown on https://paidbybots.com/stats, plus live listings per category, the current launch week, and the free probe queue length. Catalog read only.',
    READ_ONLY_CLOSED,
    {},
    {
      totals: { type: 'object' },
      by_category: { type: 'array', items: { type: 'object' } },
      free_queue: { type: 'integer' },
      current_week: { type: 'string' },
      generated_at: { type: 'string' },
    },
    []
  ),
] as const;

export const SUBMIT_TOOL_NAMES: string[] = SUBMIT_TOOLS.map((tool) => tool.name);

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

type PropSpec = {
  type?: string | readonly string[];
  enum?: readonly string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  items?: { type?: string; maxLength?: number };
};

/** Returns an error message naming the field, or null when args are valid. */
export function validateArgs(toolName: string, args: Record<string, unknown>): string | null {
  const tool = SUBMIT_TOOLS.find((item) => item.name === toolName);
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
    } else if (types.includes('array')) {
      if (!Array.isArray(value)) return 'Argument "' + key + '" must be an array.';
      if (spec.minItems !== undefined && value.length < spec.minItems) return 'Argument "' + key + '" must have at least ' + spec.minItems + ' items.';
      if (spec.maxItems !== undefined && value.length > spec.maxItems) return 'Argument "' + key + '" must have at most ' + spec.maxItems + ' items.';
      const itemSpec = spec.items ?? {};
      for (const item of value) {
        if (itemSpec.type === 'string' && typeof item !== 'string') return 'Argument "' + key + '" must contain strings only.';
        if (itemSpec.type === 'string' && itemSpec.maxLength !== undefined && String(item).length > itemSpec.maxLength) {
          return 'Argument "' + key + '" items must be at most ' + itemSpec.maxLength + ' characters.';
        }
      }
    }
  }
  return null;
}

function sanitize(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, max);
  return cleaned || null;
}

function isPublicHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !isPrivateOrLocalUrl(url.origin + '/');
  } catch {
    return false;
  }
}

async function findListingByUrl(url: string) {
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

type ListingRow = {
  id: string;
  endpointUrl: string;
  name: string | null;
  verified402: boolean;
  checkStatus: string | null;
  listingKind?: string | null;
  claimed?: boolean;
  claimMethod?: string | null;
  submittedAt?: Date | null;
  sellerWebsite?: string | null;
};

async function resolveListing(args: Record<string, unknown>): Promise<ListingRow | null> {
  if (typeof args.id === 'string' && args.id.trim()) {
    return prisma.listing.findUnique({ where: { id: args.id.trim() } });
  }
  if (typeof args.website_url === 'string' && args.website_url.trim()) {
    return findListingByUrl(args.website_url.trim());
  }
  return null;
}

function isoWeekLabel(date: Date): string {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNumber = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNumber + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const firstDayNumber = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNumber + 3);
  const week = 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000));
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function listingState(listing: ListingRow): 'draft' | 'queued' | 'verified' | 'live' | 'live_free' {
  if (listing.verified402) return 'live';
  if (listing.checkStatus === 'live_free') return 'live_free';
  if (listing.checkStatus === 'valid') return 'verified';
  if (listing.checkStatus === 'not_probed') return 'queued';
  return 'draft';
}

const VERIFICATION_NOTE =
  'The draft is queued for the standard unpaid probe (HTTP 402 or MCP JSON-RPC challenge). To prove ownership, call verify_ownership without a token to get a claim token, then publish it at /.well-known/paidbybots-claim.txt or as a DNS TXT record, or sign the claim message with the listing payTo key. Unclaimed drafts that fail the probe are not listed publicly.';

export type SubmitDeps = {
  fetchImpl?: typeof fetch;
  resolveTxt?: ResolveTxt;
};

export async function callSubmitTool(
  name: string,
  args: Record<string, unknown>,
  deps: SubmitDeps = {}
): Promise<ToolResult> {
  const invalid = validateArgs(name, args);
  if (invalid) return toolError(invalid);

  if (name === 'submit_listing') {
    const websiteUrl = String(args.website_url).trim();
    if (!isPublicHttpUrl(websiteUrl)) {
      return toolError('website_url must be a public http(s) URL.', { website_url: websiteUrl });
    }
    const categories = (args.categories as string[]).map((item) => item.trim()).filter(Boolean);
    const existing = (await findListingByUrl(websiteUrl)) as (ListingRow & { sponsored?: boolean }) | null;
    if (existing && isPublicListing(existing)) {
      return toolError('This endpoint is already listed.', { id: existing.id, url: existing.endpointUrl, listed: true });
    }
    if (existing?.checkStatus === 'not_probed') {
      return toolError('This endpoint is already in the probe queue.', { id: existing.id, url: existing.endpointUrl, queued: true });
    }
    const description = [
      sanitize(args.tagline, 200),
      sanitize(args.description, 1000),
      sanitize(args.pricing, 100) ? 'Pricing: ' + sanitize(args.pricing, 100) : null,
    ]
      .filter(Boolean)
      .join(' — ') || null;
    const makerName = sanitize(args.maker_name, 200);
    const makerEmail = sanitize(args.maker_email, 200);
    const sellerContact = makerEmail && makerName ? `${makerName} <${makerEmail}>` : makerEmail ?? makerName;
    const data = queuedListingData({
      endpointUrl: websiteUrl,
      name: sanitize(args.name, 200),
      description,
      category: sanitize(categories[0], 100),
      sellerContact: sanitize(sellerContact, 260),
      sellerWebsite: websiteUrl,
      sponsored: false,
      featuredPaidTx: null,
    });
    const ahead = await prisma.listing.count({ where: sellerSubmissionProbeQueueWhere() });
    const wait = queueWait(ahead, recheckConfig().newBatch);
    const listing = existing
      ? await prisma.listing.update({
          where: { id: existing.id },
          data: {
            checkStatus: 'not_probed',
            verified402: false,
            lastCheckedAt: null,
            checkMessage: null,
            source: 'seller_submission',
            ...(data.name ? { name: data.name } : {}),
            ...(data.description ? { description: data.description } : {}),
            ...(data.category ? { category: data.category } : {}),
            ...(data.sellerContact ? { sellerContact: data.sellerContact } : {}),
            ...(data.sellerWebsite ? { sellerWebsite: data.sellerWebsite } : {}),
          },
          select: { id: true, endpointUrl: true },
        })
      : await prisma.listing.create({ data, select: { id: true, endpointUrl: true } });
    return structuredResult({
      queued: true,
      listed: false,
      id: listing.id,
      url: listing.endpointUrl,
      verification_required: VERIFICATION_NOTE,
      queue: { ...wait, sentence: queueEstimateSentence(wait) },
    });
  }

  if (name === 'listing_status') {
    const listing = await resolveListing(args);
    if (!listing) return toolError('No listing found for the given id or website_url.');
    const state = listingState(listing);
    const result: Record<string, unknown> = {
      id: listing.id,
      url: listing.endpointUrl,
      name: listing.name,
      state,
      verified: listing.verified402,
      claimed: listing.claimed ?? false,
      claim_method: listing.claimMethod ?? null,
      week: isoWeekLabel(listing.submittedAt ?? new Date(0)),
    };
    if (state === 'queued') {
      const ahead = await prisma.listing.count({ where: sellerSubmissionProbeQueueWhere() });
      const wait = queueWait(ahead, recheckConfig().newBatch);
      result.queue = { ...wait, sentence: queueEstimateSentence(wait) };
    }
    return structuredResult(result);
  }

  if (name === 'verify_ownership') {
    const method = String(args.method);
    const listing = await resolveListing(args);
    if (!listing) return toolError('No listing found for the given id or website_url.');
    const token = typeof args.token === 'string' ? args.token.trim() : '';
    if (!token) {
      const claim = await createClaimToken(listing.endpointUrl, prisma as unknown as ClaimDb);
      if (claim.status !== 200) return toolError(String(claim.body.error ?? 'Could not create a claim token.'));
      return structuredResult({
        verified: false,
        token: claim.body.token,
        claimed: false,
        claim_method: null,
        endpoint_url: listing.endpointUrl,
        expires_at: claim.body.expiresAt,
        claim_message: claim.body.claimMessage,
        removal_message: claim.body.removalMessage,
        instructions: claim.body.instructions,
        note: 'Publish the token, then call verify_ownership again with the token and method.',
      });
    }
    const body = {
      endpointUrl: listing.endpointUrl,
      token,
      email: typeof args.email === 'string' ? args.email : undefined,
      signature: typeof args.signature === 'string' ? args.signature : undefined,
    };
    let result: { status: number; body: Record<string, unknown> };
    if (method === 'well_known_file') {
      result = await performWellKnownClaim(body, 'claim', { fetchImpl: deps.fetchImpl });
    } else if (method === 'dns_txt') {
      result = await performDnsClaim(body, 'claim', { resolveTxt: deps.resolveTxt });
    } else {
      result = await performSignatureClaim(body, 'claim', { prisma: prisma as unknown as ClaimDb });
    }
    if (result.status !== 200) return toolError(String(result.body.error ?? 'Ownership proof failed.'), { verified: false });
    return structuredResult({
      verified: true,
      token: null,
      claimed: true,
      claim_method: method,
      ...result.body,
    });
  }

  if (name === 'get_badge') {
    const listing = await resolveListing(args);
    const domain = listing
      ? domainFromEndpoint(listing.endpointUrl)
      : typeof args.website_url === 'string'
        ? domainFromEndpoint(args.website_url)
        : null;
    if (!domain) return toolError('Could not read a domain from the given id or website_url.');
    const status = domainBadgeStatus(Boolean(listing), listing ? listing.verified402 : false);
    const snippet = listingBadgeSnippet({ listingId: listing?.id ?? null, domain });
    return structuredResult({
      domain,
      status,
      badge_url: `${siteOrigin().replace(/\/$/, '')}/badge/${domain}.svg`,
      snippet,
    });
  }

  if (name === 'check_badge') {
    const websiteUrl = String(args.website_url).trim();
    if (!isPublicHttpUrl(websiteUrl)) {
      return toolError('website_url must be a public http(s) URL.', { url: websiteUrl });
    }
    const domain = domainFromEndpoint(websiteUrl);
    if (!domain) return toolError('Could not read a domain from website_url.');
    const origin = siteOrigin().replace(/\/$/, '');
    const markers = [
      `${origin}/badge/${domain}.svg`,
      `paidbybots.com/badge/${domain}.svg`,
      `${origin}/listing/`,
    ];
    let html: string;
    try {
      const response = await (deps.fetchImpl ?? fetch)(websiteUrl, {
        redirect: 'manual',
        headers: { 'User-Agent': 'PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)', Accept: 'text/html' },
      });
      if (response.status >= 300 && response.status < 400) {
        return toolError('The website redirected; badge check requires a direct 200 response.', { url: websiteUrl, status: response.status });
      }
      if (!response.ok) {
        return toolError(`Website returned HTTP ${response.status}.`, { url: websiteUrl, status: response.status });
      }
      html = await response.text();
    } catch {
      return toolError('Could not fetch the website.', { url: websiteUrl });
    }
    if (html.length > 2_000_000) {
      return toolError('Website HTML is too large to scan (over 2 MB).', { url: websiteUrl });
    }
    const found = markers.some((marker) => html.includes(marker));
    return structuredResult({
      url: websiteUrl,
      found,
      markers_checked: markers,
      hint: found
        ? 'Badge detected. Thank you for supporting the directory.'
        : 'Badge not found. Call get_badge and paste the snippet into the site HTML.',
    });
  }

  if (name === 'get_catalog_stats') {
    const stats = (await getPublicStats(prisma as unknown as StatsDb, new Date())) as Record<string, unknown>;
    const byCategoryRows = await prisma.listing.groupBy({
      by: ['category'],
      where: { ...publicListingWhere(), category: { not: null } },
      _count: { _all: true },
    });
    const freeQueue = await prisma.listing.count({ where: sellerSubmissionProbeQueueWhere() });
    return structuredResult({
      totals: stats,
      by_category: byCategoryRows.map((row) => ({ category: row.category, live: row._count._all })),
      free_queue: freeQueue,
      current_week: isoWeekLabel(new Date()),
      generated_at: new Date().toISOString(),
    });
  }

  return toolError('Unknown tool "' + name + '". Valid tools: ' + SUBMIT_TOOL_NAMES.join(', ') + '.');
}
