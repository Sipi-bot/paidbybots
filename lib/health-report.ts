import { listingBadgeSnippet } from '@/lib/domain-badge';
import {
  HEALTH_FETCH_TIMEOUT_MS,
  hostMatchesDomain,
  parseSellerDomain,
  safeHttpsFetch,
  type LookupFn,
  type SafeFetchOutcome,
} from '@/lib/health-ssrf';

export const BASE_NETWORK = 'eip155:8453';
export const BSC_NETWORK = 'eip155:56';
export const BSC_USDC = '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d';
export const BASE_USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';

const KNOWN_USDC = new Set([
  'usdc',
  'usd coin',
  'usdc.base',
  BASE_USDC,
  BSC_USDC,
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
  '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
  '0x0b2c639c533813f4aa9d7837caf62653d097ff85',
]);

export type HealthFix = {
  priority: number;
  title: string;
  detail: string;
};

export type DirectoryPresence = {
  listed: boolean;
  verified: boolean;
  listingId: string | null;
};

export type ResourceProbe = {
  url: string;
  status: number | null;
  returned402: boolean;
  v2Header: boolean;
  networks: string[];
  assets: string[];
  usdcRecognized: boolean;
  bscUsdcRecognized: boolean;
  mppTempo: boolean;
  corsStar: boolean;
  corsExposed: boolean;
  jsonError: boolean;
  latencyMs: number | null;
  error: string | null;
};

export type HealthChecks = {
  wellKnownExists: boolean;
  wellKnownValidJson: boolean;
  wellKnownVersion: string | null;
  resourcesSampled: number;
  any402: boolean;
  anyV2Header: boolean;
  networks: string[];
  offersBase: boolean;
  offersBsc: boolean;
  usdcRecognized: boolean;
  bscUsdcRecognized: boolean;
  mppTempo: boolean;
  corsStar: boolean;
  corsExposed: boolean;
  structuredJsonErrors: boolean;
  medianLatencyMs: number | null;
  agentCard: boolean;
  mcp: boolean;
  llmsTxt: boolean;
  listed: boolean;
  verified: boolean;
};

export type HealthReport = {
  domain: string;
  score: number;
  summary: string;
  highlights: string[];
  checks: HealthChecks;
  probes: ResourceProbe[];
  fixes: HealthFix[];
  directory: DirectoryPresence;
  badgeSnippet: string;
  paid: false;
};

export type HealthReportDeps = {
  fetchImpl?: typeof fetch;
  lookup?: LookupFn;
  directory?: DirectoryPresence;
  origin?: string;
};

function header(headers: Headers, name: string): string {
  return headers.get(name) ?? '';
}

function parseJson(text: string): unknown | null {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readVersion(doc: unknown): string | null {
  const record = asRecord(doc);
  if (!record) return null;
  const raw = record.x402Version ?? record.version;
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  return null;
}

function resourceUrl(entry: unknown, domain: string): string | null {
  if (typeof entry === 'string') {
    try {
      const url = new URL(entry, `https://${domain}`);
      return url.toString();
    } catch {
      return null;
    }
  }
  const record = asRecord(entry);
  if (!record) return null;
  const raw = record.url ?? record.resource ?? record.endpoint ?? record.href;
  if (typeof raw === 'string') return resourceUrl(raw, domain);
  if (raw && typeof raw === 'object' && typeof (raw as { url?: unknown }).url === 'string') {
    return resourceUrl((raw as { url: string }).url, domain);
  }
  return null;
}


/** Large manifests are truncated by the fetch body cap, so JSON.parse fails.
 * Fall back to extracting resource URLs and version from the raw text. */
export function sampleUrlsFromRawManifest(text: string, domain: string, limit = 5): string[] {
  const found: string[] = [];
  const re = /"(?:url|resource|endpoint|href)"\s*:\s*"(https:\/\/[^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    try {
      const url = new URL(m[1]);
      if (url.protocol === 'https:' && hostMatchesDomain(url.hostname, domain) && !found.includes(url.toString())) found.push(url.toString());
    } catch { /* skip */ }
  }
  if (found.length <= limit) return found;
  const stride = found.length / limit;
  return Array.from({ length: limit }, (_, i) => found[Math.floor(i * stride)]);
}
export function versionFromRawManifest(text: string): string | null {
  const m = text.match(/"(?:x402Version|version)"\s*:\s*"?([0-9]+)"?/);
  return m ? m[1] : null;
}

export function sampleResourceUrls(doc: unknown, domain: string, limit = 5): string[] {
  const found: string[] = [];
  const push = (value: string | null) => {
    if (!value || found.includes(value) || found.length >= limit) return;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:') return;
      if (!hostMatchesDomain(url.hostname, domain)) return;
      found.push(url.toString());
    } catch {
      // Skip unparseable resource URLs.
    }
  };

  if (Array.isArray(doc)) {
    for (const entry of doc) push(resourceUrl(entry, domain));
    return found;
  }

  const record = asRecord(doc);
  if (!record) return found;
  const lists = [record.resources, record.items, record.endpoints, record.accepts];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) push(resourceUrl(entry, domain));
  }
  if (typeof record.resource === 'string') push(resourceUrl(record.resource, domain));
  return found;
}

function decodePaymentHeader(value: string): unknown | null {
  if (!value) return null;
  const direct = parseJson(value);
  if (direct) return direct;
  try {
    return parseJson(Buffer.from(value, 'base64').toString('utf-8'));
  } catch {
    return null;
  }
}

function collectAccepts(body: unknown, paymentHeader: string): Array<Record<string, unknown>> {
  const accepts: Array<Record<string, unknown>> = [];
  const fromDoc = (doc: unknown) => {
    const record = asRecord(doc);
    if (!record || !Array.isArray(record.accepts)) return;
    for (const entry of record.accepts) {
      const accept = asRecord(entry);
      if (accept) accepts.push(accept);
    }
  };
  fromDoc(body);
  fromDoc(decodePaymentHeader(paymentHeader));
  return accepts;
}

function normalizeNetwork(value: string): string {
  const network = value.trim().toLowerCase();
  if (network === 'base' || network === 'base-mainnet' || network === '8453') return BASE_NETWORK;
  if (network === 'bsc' || network === 'bnb' || network === 'binance' || network === '56') return BSC_NETWORK;
  return network;
}

function isKnownUsdc(asset: string): boolean {
  return KNOWN_USDC.has(asset.trim().toLowerCase());
}

function isBscUsdc(asset: string, network: string): boolean {
  return normalizeNetwork(network) === BSC_NETWORK && asset.trim().toLowerCase() === BSC_USDC;
}

function corsAllowsStar(headers: Headers): boolean {
  return header(headers, 'access-control-allow-origin').trim() === '*';
}

function corsExposesPayment(headers: Headers): boolean {
  const exposed = header(headers, 'access-control-expose-headers').toLowerCase();
  if (!exposed) return false;
  if (exposed.trim() === '*') return true;
  return exposed.includes('payment-required') || exposed.includes('www-authenticate');
}

function looksLikeJsonError(status: number, bodyText: string, headers: Headers): boolean {
  if (status < 400 || status === 402) return false;
  const parsed = parseJson(bodyText);
  const record = asRecord(parsed);
  if (!record) return false;
  const type = header(headers, 'content-type').toLowerCase();
  if (type && !type.includes('json') && !type.includes('javascript')) {
    // Still accept a JSON object even if the content type is missing or generic.
  }
  return typeof record.error === 'string' || typeof record.message === 'string' || typeof record.detail === 'string';
}

async function fetchPath(
  domain: string,
  path: string,
  deps: HealthReportDeps,
  init?: { method?: string; headers?: Record<string, string>; body?: string }
): Promise<SafeFetchOutcome> {
  return safeHttpsFetch(`https://${domain}${path}`, {
    fetchImpl: deps.fetchImpl,
    lookup: deps.lookup,
    timeoutMs: HEALTH_FETCH_TIMEOUT_MS,
    method: init?.method,
    headers: init?.headers,
    body: init?.body,
  });
}

async function probeResource(url: string, deps: HealthReportDeps): Promise<ResourceProbe> {
  const empty: ResourceProbe = {
    url,
    status: null,
    returned402: false,
    v2Header: false,
    networks: [],
    assets: [],
    usdcRecognized: false,
    bscUsdcRecognized: false,
    mppTempo: false,
    corsStar: false,
    corsExposed: false,
    jsonError: false,
    latencyMs: null,
    error: null,
  };

  const getResult = await safeHttpsFetch(url, {
    fetchImpl: deps.fetchImpl,
    lookup: deps.lookup,
    timeoutMs: HEALTH_FETCH_TIMEOUT_MS,
    headers: { Origin: 'https://paidbybots.com' },
  });

  let outcome = getResult;
  if (getResult.ok && getResult.status !== 402 && !url.includes('?')) {
    // Paid routes often validate input before quoting 402. Retry unpaid with
    // harmless example values for common parameter names.
    const example = 'domain=example.com&url=https%3A%2F%2Fexample.com&symbol=BTC&from=EUR&to=USD&amount=100&name=Example&query=test&q=test&address=0x0000000000000000000000000000000000000000&wallet=0x0000000000000000000000000000000000000000&iban=DE89370400440532013000&vat=DE123456789&email=test%40example.com&text=hello&input=hello&store=example.myshopify.com';
    const retry = await safeHttpsFetch(`${url}?${example}`, {
      fetchImpl: deps.fetchImpl,
      lookup: deps.lookup,
      timeoutMs: HEALTH_FETCH_TIMEOUT_MS,
      headers: { Origin: 'https://paidbybots.com' },
    });
    if (retry.ok && retry.status === 402) outcome = retry;
  }
  if (outcome.ok && outcome.status !== 402) {
    const postResult = await safeHttpsFetch(url, {
      fetchImpl: deps.fetchImpl,
      lookup: deps.lookup,
      timeoutMs: HEALTH_FETCH_TIMEOUT_MS,
      method: 'POST',
      headers: { Origin: 'https://paidbybots.com', 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (postResult.ok && postResult.status === 402) outcome = postResult;
  }

  if (!outcome.ok) {
    return { ...empty, error: outcome.error, latencyMs: outcome.latencyMs };
  }

  const paymentHeader = header(outcome.headers, 'payment-required');
  const body = parseJson(outcome.bodyText);
  const accepts = collectAccepts(body, paymentHeader);
  const networks = [...new Set(accepts.map((accept) => (typeof accept.network === 'string' ? normalizeNetwork(accept.network) : '')).filter(Boolean))];
  const assets = [...new Set(accepts.map((accept) => (typeof accept.asset === 'string' ? accept.asset.trim() : '')).filter(Boolean))];
  const www = header(outcome.headers, 'www-authenticate');

  return {
    url,
    status: outcome.status,
    returned402: outcome.status === 402,
    v2Header: Boolean(paymentHeader),
    networks,
    assets,
    usdcRecognized: assets.some((asset) => isKnownUsdc(asset)),
    bscUsdcRecognized: accepts.some(
      (accept) =>
        typeof accept.asset === 'string' &&
        typeof accept.network === 'string' &&
        isBscUsdc(accept.asset, accept.network)
    ),
    mppTempo: /^payment\b/i.test(www.trim()) || /(?:^|,\s*)payment\b/i.test(www),
    corsStar: corsAllowsStar(outcome.headers),
    corsExposed: corsExposesPayment(outcome.headers),
    jsonError: looksLikeJsonError(outcome.status, outcome.bodyText, outcome.headers),
    latencyMs: outcome.latencyMs,
    error: null,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

export function scoreHealthChecks(checks: HealthChecks): number {
  let score = 0;
  if (checks.wellKnownExists) score += 12;
  if (checks.wellKnownValidJson) score += 8;
  if (checks.wellKnownVersion) score += 5;
  if (checks.any402) score += 18;
  if (checks.anyV2Header) score += 10;
  if (checks.offersBase) score += 8;
  if (checks.offersBsc) score += 6;
  if (checks.usdcRecognized) score += 8;
  if (checks.mppTempo) score += 3;
  if (checks.corsStar && checks.corsExposed) score += 5;
  if (checks.structuredJsonErrors) score += 4;
  if (checks.medianLatencyMs !== null && checks.medianLatencyMs <= 2000) score += 4;
  if (checks.agentCard) score += 3;
  if (checks.mcp) score += 3;
  if (checks.llmsTxt) score += 2;
  if (checks.listed) score += 1;
  return Math.min(100, score);
}

export function buildHealthFixes(checks: HealthChecks): HealthFix[] {
  const fixes: HealthFix[] = [];
  if (!checks.any402) {
    fixes.push({
      priority: 1,
      title: 'Agents never see a payment request',
      detail: 'None of the sampled resources returned HTTP 402. Paying agents skip endpoints that do not ask for payment.',
    });
  }
  if (!checks.wellKnownExists) {
    fixes.push({
      priority: 2,
      title: 'Publish /.well-known/x402',
      detail: 'Agents look for a discovery file at /.well-known/x402 before they try individual URLs.',
    });
  } else if (!checks.wellKnownValidJson) {
    fixes.push({
      priority: 2,
      title: 'Make /.well-known/x402 valid JSON',
      detail: 'The discovery file exists but is not valid JSON, so agents cannot read your resource list.',
    });
  }
  if (checks.any402 && !checks.offersBsc) {
    fixes.push({
      priority: 3,
      title: "Agents on BSC can't pay you",
      detail: `Add a payment option on BNB Smart Chain (${BSC_NETWORK}) with USDC ${BSC_USDC} (18 decimals).`,
    });
  }
  if (checks.offersBsc && !checks.bscUsdcRecognized) {
    fixes.push({
      priority: 3,
      title: 'BSC USDC asset is not the recognized contract',
      detail: `On ${BSC_NETWORK}, agents expect USDC ${BSC_USDC} with 18 decimals.`,
    });
  }
  if (checks.any402 && !checks.offersBase) {
    fixes.push({
      priority: 4,
      title: "Agents on Base can't pay you",
      detail: `Add a payment option on Base (${BASE_NETWORK}) with USDC.`,
    });
  }
  if (checks.any402 && !checks.usdcRecognized) {
    fixes.push({
      priority: 4,
      title: 'USDC asset is not recognized',
      detail: 'Use a known USDC contract address or the USDC ticker so wallets can price the call.',
    });
  }
  if (checks.any402 && !checks.anyV2Header) {
    fixes.push({
      priority: 5,
      title: 'Add the x402 v2 PAYMENT-REQUIRED header',
      detail: 'x402 v2 clients read payment terms from the PAYMENT-REQUIRED header, not only from the JSON body.',
    });
  }
  if (!checks.wellKnownVersion) {
    fixes.push({
      priority: 6,
      title: 'Declare an x402 version in the discovery file',
      detail: 'Set version or x402Version so agents know whether to send a v1 body or a v2 header.',
    });
  }
  if (checks.any402 && !(checks.corsStar && checks.corsExposed)) {
    fixes.push({
      priority: 7,
      title: 'Browser agents cannot read the payment headers',
      detail: 'Return Access-Control-Allow-Origin: * and expose PAYMENT-REQUIRED (and WWW-Authenticate if you use it).',
    });
  }
  if (!checks.mppTempo) {
    fixes.push({
      priority: 8,
      title: 'MPP Tempo clients do not see a Payment challenge',
      detail: 'Some agents look for WWW-Authenticate: Payment in addition to x402.',
    });
  }
  if (!checks.structuredJsonErrors) {
    fixes.push({
      priority: 9,
      title: 'Return structured JSON errors',
      detail: 'When a request fails, a JSON body with error or message helps agents retry or stop cleanly.',
    });
  }
  if (checks.medianLatencyMs !== null && checks.medianLatencyMs > 2000) {
    fixes.push({
      priority: 10,
      title: 'Unpaid checks are slow',
      detail: `Median unpaid response time was ${checks.medianLatencyMs} ms. Agents often abandon calls after a couple of seconds.`,
    });
  }
  if (!checks.agentCard) {
    fixes.push({
      priority: 11,
      title: 'Publish an agent card',
      detail: 'Add /.well-known/agent-card.json or /agent.json so agent catalogs can describe the service.',
    });
  }
  if (!checks.mcp) {
    fixes.push({
      priority: 12,
      title: 'Expose MCP discovery',
      detail: 'Serve /mcp or /.well-known/mcp.json so MCP clients can find the service.',
    });
  }
  if (!checks.llmsTxt) {
    fixes.push({
      priority: 13,
      title: 'Publish llms.txt',
      detail: 'A short llms.txt file tells language-model agents what the API does and how to pay.',
    });
  }
  if (!checks.listed) {
    fixes.push({
      priority: 14,
      title: 'This domain is not listed on PaidByBots',
      detail: 'Submit or claim the endpoint so the directory can send verified traffic.',
    });
  } else if (!checks.verified) {
    fixes.push({
      priority: 14,
      title: 'The PaidByBots listing is not verified',
      detail: 'The domain is listed, but no row currently has a passing live 402 check.',
    });
  }
  return fixes.sort((left, right) => left.priority - right.priority);
}

function summaryFor(domain: string, score: number, checks: HealthChecks, fixes: HealthFix[]): { summary: string; highlights: string[] } {
  const highlights: string[] = [];
  highlights.push(checks.any402 ? 'At least one sampled resource returned HTTP 402.' : 'No sampled resource returned HTTP 402.');
  highlights.push(checks.offersBase ? 'Base (eip155:8453) is offered.' : 'Base (eip155:8453) was not offered.');
  highlights.push(checks.offersBsc ? 'BSC (eip155:56) is offered.' : "Agents on BSC can't pay you.");
  highlights.push(checks.listed ? (checks.verified ? 'Listed and verified on PaidByBots.' : 'Listed on PaidByBots, not verified.') : 'Not listed on PaidByBots.');
  const top = fixes[0]?.title;
  const summary = top
    ? `${domain} scored ${score}/100. First issue: ${top}.`
    : `${domain} scored ${score}/100. The sampled checks passed.`;
  return { summary, highlights };
}

async function existsOk(domain: string, path: string, deps: HealthReportDeps): Promise<boolean> {
  const result = await fetchPath(domain, path, deps);
  return result.ok && result.status >= 200 && result.status < 300;
}

export async function runSellerHealthReport(domainInput: string, deps: HealthReportDeps = {}): Promise<
  { ok: true; report: HealthReport } | { ok: false; error: string; blocked?: boolean }
> {
  const parsed = parseSellerDomain(domainInput);
  if (!parsed.ok) return { ok: false, error: parsed.error, blocked: parsed.error.includes('not allowed') };
  const domain = parsed.domain;
  const directory = deps.directory ?? { listed: false, verified: false, listingId: null };

  const wellKnown = await fetchPath(domain, '/.well-known/x402', deps);
  if (!wellKnown.ok && wellKnown.blocked) {
    return { ok: false, error: wellKnown.error, blocked: true };
  }

  const wellKnownExists = wellKnown.ok && wellKnown.status >= 200 && wellKnown.status < 300;
  const wellKnownDoc = wellKnown.ok ? parseJson(wellKnown.bodyText) : null;
  const wellKnownValidJson = wellKnownExists && (wellKnownDoc !== null || /"resources"\s*:/.test(wellKnown.ok ? wellKnown.bodyText : ''));
  const rawManifest = wellKnown.ok ? wellKnown.bodyText : '';
  const wellKnownVersion = wellKnownValidJson ? readVersion(wellKnownDoc) : (wellKnownExists ? versionFromRawManifest(rawManifest) : null);
  const sampled = wellKnownValidJson
    ? sampleResourceUrls(wellKnownDoc, domain, 20)
    : (wellKnownExists ? sampleUrlsFromRawManifest(rawManifest, domain, 20) : []);

  const probes: ResourceProbe[] = [];
  for (const url of sampled) {
    probes.push(await probeResource(url, deps));
    // Many paid routes need valid input before they quote 402. Keep sampling
    // until one quotes, then stop to bound latency.
    if (probes.some((probe) => probe.returned402) && probes.length >= 3) break;
  }

  const missing = await fetchPath(domain, '/.well-known/paidbybots-health-missing', deps);
  const structuredJsonErrors =
    probes.some((probe) => probe.jsonError) ||
    (missing.ok && looksLikeJsonError(missing.status, missing.bodyText, missing.headers));

  const [agentCardJson, agentJson, agentCardRoot, mcpPath, mcpWellKnown, llmsTxt] = await Promise.all([
    existsOk(domain, '/.well-known/agent-card.json', deps),
    existsOk(domain, '/.well-known/agent.json', deps),
    existsOk(domain, '/agent.json', deps),
    existsOk(domain, '/mcp', deps),
    existsOk(domain, '/.well-known/mcp.json', deps),
    existsOk(domain, '/llms.txt', deps),
  ]);

  const networks = [...new Set(probes.flatMap((probe) => probe.networks))];
  const latencies = probes.map((probe) => probe.latencyMs).filter((value): value is number => typeof value === 'number');
  const checks: HealthChecks = {
    wellKnownExists,
    wellKnownValidJson,
    wellKnownVersion,
    resourcesSampled: sampled.length,
    any402: probes.some((probe) => probe.returned402),
    anyV2Header: probes.some((probe) => probe.v2Header),
    networks,
    offersBase: networks.includes(BASE_NETWORK),
    offersBsc: networks.includes(BSC_NETWORK),
    usdcRecognized: probes.some((probe) => probe.usdcRecognized),
    bscUsdcRecognized: probes.some((probe) => probe.bscUsdcRecognized),
    mppTempo: probes.some((probe) => probe.mppTempo),
    corsStar: probes.some((probe) => probe.corsStar),
    corsExposed: probes.some((probe) => probe.corsExposed),
    structuredJsonErrors,
    medianLatencyMs: median(latencies),
    agentCard: agentCardJson || agentJson || agentCardRoot,
    mcp: mcpPath || mcpWellKnown,
    llmsTxt,
    listed: directory.listed,
    verified: directory.verified,
  };

  const score = scoreHealthChecks(checks);
  const fixes = buildHealthFixes(checks);
  const { summary, highlights } = summaryFor(domain, score, checks, fixes);

  return {
    ok: true,
    report: {
      domain,
      score,
      summary,
      highlights,
      checks,
      probes,
      fixes,
      directory,
      badgeSnippet: listingBadgeSnippet({ listingId: directory.listingId, domain, origin: deps.origin }),
      paid: false,
    },
  };
}

export function publicHealthSummary(report: HealthReport) {
  return {
    domain: report.domain,
    score: report.score,
    summary: report.summary,
    highlights: report.highlights,
    listed: report.directory.listed,
    verified: report.directory.verified,
    listingId: report.directory.listingId,
    badgeSnippet: report.badgeSnippet,
    unlocked: false as const,
    paid: false as const,
  };
}

export function fullHealthReport(report: HealthReport) {
  return {
    ...publicHealthSummary(report),
    unlocked: true as const,
    checks: report.checks,
    probes: report.probes,
    fixes: report.fixes,
  };
}

export type DirectoryDb = {
  listing: {
    findMany: (args: {
      where: { endpointUrl: { contains: string } };
      select: { id: true; endpointUrl: true; verified402: true };
      take: number;
    }) => Promise<Array<{ id: string; endpointUrl: string; verified402: boolean }>>;
  };
};

export async function lookupDirectoryPresence(db: DirectoryDb, domain: string): Promise<DirectoryPresence> {
  const rows = await db.listing.findMany({
    where: { endpointUrl: { contains: domain } },
    select: { id: true, endpointUrl: true, verified402: true },
    take: 50,
  });
  const matched = rows.filter((row) => {
    try {
      return hostMatchesDomain(new URL(row.endpointUrl).hostname, domain);
    } catch {
      return false;
    }
  });
  const verified = matched.find((row) => row.verified402) ?? null;
  const first = verified ?? matched[0] ?? null;
  return {
    listed: matched.length > 0,
    verified: Boolean(verified),
    listingId: first?.id ?? null,
  };
}
