import { provenanceIsForbidden, urlIsForbiddenSource } from '@/lib/importers/policy';
import type { ImportRow } from '@/lib/importers/types';
import { isKaspaAddress } from '@/lib/kaspa-address';
import { atomicToDecimal, decimalToAtomic, isBscNetwork } from '@/lib/payment-display';

const PERSONAL_KEYS = new Set([
  'email',
  'contact',
  'contact_email',
  'contactemail',
  'seller_email',
  'seller_name',
  'seller_contact',
  'owner',
  'owner_email',
  'owner_name',
  'author',
  'author_email',
]);

export function stringField(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
}

export function normalizeNetwork(value: string | null): string | null {
  if (!value) return null;
  const network = value.trim().toLowerCase();
  if (network === 'base' || network === 'base-mainnet' || network === 'bse') return 'eip155:8453';
  return network;
}

export function normalizePayTo(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const evm = trimmed.toLowerCase();
  if (/^0x[a-f0-9]{40}$/.test(evm)) return evm;
  return isKaspaAddress(trimmed) ? trimmed : null;
}

export function priceToAtomic(priceUsd: string | null, asset: string | null, network?: string | null): string | null {
  if (!priceUsd) return null;
  return decimalToAtomic(priceUsd, asset || '', network);
}

function baseRow(partial: Omit<ImportRow, 'claimed' | 'sponsored' | 'operatorType' | 'verified402' | 'hasOpenapi' | 'hasWellKnownX402' | 'hasLlmsTxt' | 'method'> & {
  method?: string;
  verified402?: boolean;
  hasOpenapi?: boolean;
  hasWellKnownX402?: boolean;
  hasLlmsTxt?: boolean;
}): ImportRow {
  return {
    method: partial.method || 'GET',
    claimed: false,
    sponsored: false,
    operatorType: 'third_party',
    verified402: partial.verified402 === true,
    hasOpenapi: partial.hasOpenapi === true,
    hasWellKnownX402: partial.hasWellKnownX402 === true,
    hasLlmsTxt: partial.hasLlmsTxt === true,
    endpointUrl: partial.endpointUrl,
    name: partial.name,
    description: partial.description,
    category: partial.category,
    priceUsd: partial.priceUsd,
    priceAtomic: partial.priceAtomic,
    asset: partial.asset,
    network: partial.network,
    payTo: partial.payTo,
    scheme: partial.scheme,
    x402Version: partial.x402Version ?? null,
    source: partial.source,
    sourceLicense: partial.sourceLicense,
    sourceUrl: partial.sourceUrl,
  };
}

const KNOWN_USDC_EARLY = new Set(['0x833589fcd6edb6e08f4c7c32d4f71b54bda02913','0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d','0xaf88d065e77c8cc2239327c5edb3a432268e5831']);

function paymentFrom(record: Record<string, unknown>, fallback: Record<string, unknown>): {
  priceUsd: string | null;
  asset: string | null;
  network: string | null;
  payTo: string | null;
  scheme: string | null;
  priceAtomic: string | null;
} {
  const accepts = Array.isArray(record.accepts) ? (record.accepts[0] as Record<string, unknown> | undefined) : undefined;
  const nested = accepts && typeof accepts === 'object' ? accepts : {};
  // OpenAPI x-payment-info commonly nests the fixed price under price.amount
  // and the x402 terms under protocols[].x402. Manifest-level payment terms
  // are also passed as fallback for sellers that declare them once per origin.
  const priceRecord = record.price && typeof record.price === 'object'
    ? record.price as Record<string, unknown>
    : {};
  const protocol = Array.isArray(record.protocols)
    ? record.protocols.find((item): item is Record<string, unknown> =>
        !!item && typeof item === 'object' && !!(item as Record<string, unknown>).x402)
    : undefined;
  const protocolTerms = protocol?.x402 && typeof protocol.x402 === 'object'
    ? protocol.x402 as Record<string, unknown>
    : {};
  const fallbackPayment = fallback.payment && typeof fallback.payment === 'object'
    ? fallback.payment as Record<string, unknown>
    : fallback;
  const rawPriceUsd = stringField(record, ['price_usd', 'price_usdc', 'priceUsd', 'priceUsdc', 'price', 'min_price_usd', 'amount_usd'])
    ?? stringField(priceRecord, ['amount', 'price_usd', 'price_usdc'])
    ?? stringField(fallback, ['min_price_usd', 'price_usd', 'price_usdc'])
    ?? stringField(fallbackPayment, ['price_usd', 'price_usdc'])
    ?? stringField(nested, ['price']);
  const priceUsd = rawPriceUsd?.replace(/^\$\s*/, '') ?? null;
  const rawAsset = stringField(record, ['asset_symbol'])
    ?? stringField(protocolTerms, ['asset'])
    ?? stringField(nested, ['asset'])
    ?? stringField(record, ['asset', 'asset_address', 'asset_contract'])
    ?? stringField(fallbackPayment, ['asset', 'asset_symbol', 'asset_address', 'asset_contract'])
    ?? stringField(record, ['price_currency', 'currency'])
    ?? stringField(priceRecord, ['currency']);
  const asset = rawAsset && /^0x[a-fA-F0-9]{40}$/.test(rawAsset)
    ? (KNOWN_USDC_EARLY.has(rawAsset.toLowerCase()) ? 'USDC' : rawAsset.toLowerCase())
    : (rawAsset ?? 'USDC').toUpperCase();
  const network = normalizeNetwork(
    stringField(record, ['network'])
      ?? stringField(protocolTerms, ['network'])
      ?? (Array.isArray(fallback.networks_caip2) ? String(fallback.networks_caip2[0] ?? '') : null)
      ?? (Array.isArray(record.chains) ? String(record.chains[0] ?? '') : null)
      ?? stringField(nested, ['network'])
      ?? stringField(fallbackPayment, ['network'])
      ?? stringField(fallback, ['network'])
  );
  const payTo = normalizePayTo(
    stringField(record, ['payTo', 'pay_to', 'payout'])
      ?? stringField(protocolTerms, ['payTo', 'pay_to'])
      ?? stringField(nested, ['payTo', 'pay_to'])
      ?? stringField(fallbackPayment, ['payTo', 'pay_to', 'payout'])
      ?? stringField(fallback, ['payTo', 'pay_to', 'payout'])
  );
  const scheme = stringField(record, ['scheme'])
    ?? stringField(protocolTerms, ['scheme'])
    ?? stringField(nested, ['scheme'])
    ?? stringField(fallbackPayment, ['scheme']);
  const explicitAtomic = stringField(record, ['price_atomic', 'priceAtomic', 'maxAmountRequired'])
    ?? stringField(protocolTerms, ['amountAtomic', 'price_atomic', 'maxAmountRequired', 'amount'])
    ?? stringField(nested, ['maxAmountRequired', 'amount']);
  const priceAtomic = explicitAtomic && /^\d+$/.test(explicitAtomic) ? explicitAtomic : priceToAtomic(priceUsd, asset, network);
  const derivedPriceUsd = !priceUsd && priceAtomic && asset === 'USDC'
    ? (isBscNetwork(network) ? atomicToDecimal(priceAtomic, asset, network) : trimDecimal(String(Number(priceAtomic) / 1_000_000)))
    : priceUsd;
  return { priceUsd: derivedPriceUsd, asset, network, payTo, scheme, priceAtomic };
}

export function endpointUrlFrom(record: Record<string, unknown>, baseUrl: string | null): string | null {
  const direct = stringField(record, ['url', 'endpoint_url', 'endpointUrl', 'resource', 'href']);
  if (direct && /^https?:\/\//i.test(direct)) return direct;
  const path = stringField(record, ['path']);
  if (path && baseUrl) {
    try {
      return new URL(path, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).toString();
    } catch {
      return null;
    }
  }
  return direct;
}

const KNOWN_USDC = new Set([
  '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
]);

/** x402 List detail responses are `{ data, provenance }`. List rows are already flat. */
export function unwrapX402ListDetail(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const record = payload as Record<string, unknown>;
  const data = record.data;
  if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>;
  return record;
}

function trimDecimal(value: string): string {
  if (!/^\d+(\.\d+)?$/.test(value)) return value;
  if (!value.includes('.')) return value;
  const trimmed = value.replace(/0+$/, '').replace(/\.$/, '');
  return trimmed === '' ? '0' : trimmed;
}

function assetSymbol(record: Record<string, unknown>): string | null {
  const name = stringField(record, ['asset_name', 'asset']);
  if (name && /^(usdc|usd coin)$/i.test(name)) return 'USDC';
  const address = (stringField(record, ['asset_address_norm', 'asset_address']) ?? '').toLowerCase();
  if (KNOWN_USDC.has(address)) return 'USDC';
  if (name && /^[A-Za-z0-9.]{2,12}$/.test(name)) return name.toUpperCase();
  return null;
}

function paymentFromListPricing(
  record: Record<string, unknown>,
  fallback: Record<string, unknown>
): ReturnType<typeof paymentFrom> {
  const base = paymentFrom(record, fallback);
  const pricing = Array.isArray(record.pricing)
    ? record.pricing.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    : [];
  if (pricing.length === 0) return base;
  const preferred = pricing.find((item) => normalizeNetwork(stringField(item, ['network_caip2', 'network'])) === 'eip155:8453')
    ?? pricing[0];
  const priceUsdRaw = stringField(preferred, ['price_usd', 'priceUsd']);
  const atomic = stringField(preferred, ['price', 'maxAmountRequired', 'amount']);
  return {
    priceUsd: priceUsdRaw ? trimDecimal(priceUsdRaw) : base.priceUsd,
    priceAtomic: atomic && /^\d+$/.test(atomic) ? atomic : base.priceAtomic,
    asset: assetSymbol(preferred) ?? base.asset,
    network: normalizeNetwork(stringField(preferred, ['network_caip2', 'network'])) ?? base.network,
    payTo: normalizePayTo(stringField(preferred, ['pay_to', 'payTo'])) ?? base.payTo,
    scheme: stringField(preferred, ['scheme']) ?? base.scheme,
  };
}

function isServiceRoot(url: string, baseUrl: string): boolean {
  try {
    const resource = new URL(url);
    const base = new URL(baseUrl);
    return resource.origin === base.origin && (resource.pathname === '/' || resource.pathname === '') && resource.search === '';
  } catch {
    return url.replace(/\/$/, '') === baseUrl.replace(/\/$/, '');
  }
}

export function mapX402ListService(
  service: Record<string, unknown>,
  detail?: Record<string, unknown> | null
): ImportRow[] {
  const detailService = unwrapX402ListDetail(detail);
  if (provenanceIsForbidden(service.source) || provenanceIsForbidden(detailService?.source)) return [];
  const merged = { ...service, ...(detailService ?? {}) };
  const slug = stringField(merged, ['slug']) ?? '';
  const sourceUrl = slug
    ? `https://x402-list.com/api/v1/services/${encodeURIComponent(slug)}`
    : 'https://x402-list.com/api/v1/services';
  const baseUrl = stringField(merged, ['base_url', 'baseUrl']);
  const endpoints = Array.isArray(detailService?.endpoints) ? detailService.endpoints : [];
  const rows: ImportRow[] = [];

  for (const endpoint of endpoints) {
    if (!endpoint || typeof endpoint !== 'object') continue;
    const record = endpoint as Record<string, unknown>;
    if (record.is_active === false) continue;
    const endpointUrl = endpointUrlFrom(record, baseUrl);
    if (!endpointUrl || !baseUrl || isServiceRoot(endpointUrl, baseUrl) || urlIsForbiddenSource(endpointUrl)) continue;
    const payment = paymentFromListPricing(record, merged);
    rows.push(baseRow({
      endpointUrl,
      method: (stringField(record, ['method']) ?? 'GET').toUpperCase(),
      name: stringField(record, ['name', 'title']) ?? stringField(merged, ['name']),
      description: stringField(record, ['description']) ?? stringField(merged, ['description']),
      category: stringField(merged, ['category']),
      ...payment,
      source: 'x402_list',
      sourceLicense: 'CC BY 4.0',
      sourceUrl,
    }));
  }

  if (rows.length === 0 && baseUrl && !urlIsForbiddenSource(baseUrl)) {
    const payment = paymentFrom(merged, merged);
    const serviceRow = baseRow({
      endpointUrl: baseUrl,
      method: 'GET',
      name: stringField(merged, ['name']),
      description: stringField(merged, ['description']),
      category: stringField(merged, ['category']),
      ...payment,
      source: 'x402_list',
      sourceLicense: 'CC BY 4.0',
      sourceUrl,
    });
    rows.push({
      ...serviceRow,
      verified402: false,
      checkStatus: 'service_level',
      checkMessage: 'x402 List published a service base URL and no paid resource path. Excluded from the verified directory.',
    });
  } else if (baseUrl && !urlIsForbiddenSource(baseUrl) && !rows.some((row) => isServiceRoot(row.endpointUrl, baseUrl))) {
    const serviceRow = baseRow({
      endpointUrl: baseUrl,
      method: 'GET',
      name: stringField(merged, ['name']),
      description: stringField(merged, ['description']),
      category: stringField(merged, ['category']),
      ...paymentFrom(merged, merged),
      source: 'x402_list',
      sourceLicense: 'CC BY 4.0',
      sourceUrl,
    });
    rows.push({
      ...serviceRow,
      verified402: false,
      checkStatus: 'service_level',
      checkMessage: 'Service base URL. Paid resources from this service are stored as separate rows.',
    });
  }

  return rows;
}

export function mapNohumansListing(raw: Record<string, unknown>): ImportRow | null {
  for (const key of Object.keys(raw)) {
    if (PERSONAL_KEYS.has(key.toLowerCase())) {
      // Personal fields are ignored below; this loop only documents the drop.
    }
  }
  const protocol = stringField(raw, ['protocol']);
  if (protocol && protocol.toLowerCase() !== 'x402') return null;
  const endpointUrl = endpointUrlFrom(raw, null);
  if (!endpointUrl || urlIsForbiddenSource(endpointUrl)) return null;
  const id = stringField(raw, ['id', 'slug']);
  const payment = paymentFrom(raw, raw);
  const row = baseRow({
    endpointUrl,
    method: (stringField(raw, ['method']) ?? 'GET').toUpperCase(),
    name: stringField(raw, ['name', 'title']),
    description: stringField(raw, ['description']),
    category: stringField(raw, ['category']),
    ...payment,
    source: 'nohumans',
    sourceLicense: 'CC BY 4.0',
    sourceUrl: id ? `https://api.nohumans.directory/v1/listings/${encodeURIComponent(id)}` : 'https://api.nohumans.directory/v1/export',
  });
  return row;
}

export function mapMcpServer(entry: Record<string, unknown>): ImportRow[] {
  const server = entry.server && typeof entry.server === 'object'
    ? (entry.server as Record<string, unknown>)
    : entry;
  const remotes = Array.isArray(server.remotes) ? server.remotes : [];
  const name = stringField(server, ['title', 'name']);
  const description = stringField(server, ['description']);
  const serverName = stringField(server, ['name']);
  const sourceUrl = serverName
    ? `https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(serverName)}`
    : 'https://registry.modelcontextprotocol.io/v0/servers';
  const rows: ImportRow[] = [];
  for (const remote of remotes) {
    if (!remote || typeof remote !== 'object') continue;
    const record = remote as Record<string, unknown>;
    const type = stringField(record, ['type']);
    if (type && !['streamable-http', 'sse', 'http'].includes(type.toLowerCase())) continue;
    const endpointUrl = stringField(record, ['url']);
    if (!endpointUrl || urlIsForbiddenSource(endpointUrl)) continue;
    rows.push(baseRow({
      endpointUrl,
      method: 'POST',
      name,
      description,
      category: 'mcp',
      priceUsd: null,
      priceAtomic: null,
      asset: null,
      network: null,
      payTo: null,
      scheme: null,
      source: 'mcp_registry',
      sourceLicense: 'CC0',
      sourceUrl,
    }));
  }
  return rows;
}


function slugName(url: string): string | null {
  try { const parts = new URL(url).pathname.split('/').filter(Boolean); return parts.length ? parts[parts.length-1] : null; } catch { return null; }
}
function tagCategory(record: Record<string, unknown>): string | null {
  const tags = record.tags;
  if (Array.isArray(tags) && typeof tags[0] === 'string' && tags[0].trim()) return tags[0].trim();
  return null;
}

export function mapWellKnownX402(body: unknown, pageUrl: string): ImportRow[] {
  if (!body || typeof body !== 'object') return [];
  const doc = body as Record<string, unknown>;
  // Some sellers publish resources as plain URL strings and put the rich
  // records in an additive resourceCatalog array. Read both, dedupe by URL,
  // and prefer the object record when both describe the same endpoint.
  const lists = [doc.resources, doc.tools, doc.endpoints, doc.items, doc.services, doc.resourceCatalog]
    .filter((list): list is unknown[] => Array.isArray(list));
  if (lists.length === 0) return [];
  const byUrl = new Map<string, ImportRow>();
  for (const resources of lists) {
    for (const resource of resources) {
      const record: Record<string, unknown> | null =
        typeof resource === 'string' && resource.trim()
          ? { url: resource.trim() }
          : resource && typeof resource === 'object'
            ? (resource as Record<string, unknown>)
            : null;
      if (!record) continue;
      const endpointUrl = endpointUrlFrom(record, pageUrl);
      if (!endpointUrl || urlIsForbiddenSource(endpointUrl)) continue;
      try {
        const endpoint = new URL(endpointUrl);
        if (endpoint.origin !== new URL(pageUrl).origin) continue;
        // A templated path is documentation, not a callable endpoint.
        if (/[{}]|%7[bd]/i.test(endpoint.pathname)) continue;
      } catch { continue; }
      const existing = byUrl.get(endpointUrl);
      const payment = paymentFrom(record, doc);
      // Keep the first priced record for a shared MCP URL. A later bare or
      // differently priced tool entry must not silently overwrite its terms.
      if (existing && (existing.priceAtomic || existing.priceUsd) && (payment.priceAtomic || payment.priceUsd)) continue;
      if (existing && existing.name && existing.name !== slugName(endpointUrl)) continue;
      byUrl.set(endpointUrl, baseRow({
        endpointUrl,
        method: (stringField(record, ['method']) ?? (Array.isArray(record.methods) ? String(record.methods[0] ?? 'GET') : 'GET')).toUpperCase(),
        name: stringField(record, ['name', 'title']) ?? slugName(endpointUrl),
        description: stringField(record, ['description']),
        category: stringField(record, ['category']) ?? tagCategory(record),
        ...payment,
        x402Version: stringField(record, ['x402Version', 'version']) ?? stringField(doc, ['x402Version', 'version']),
        source: 'origin_file',
        sourceLicense: 'Public',
        sourceUrl: pageUrl,
        hasWellKnownX402: true,
      }));
    }
  }
  return [...byUrl.values()];
}
export function mapOpenApiDocument(body: unknown, pageUrl: string): ImportRow[] {
  if (!body || typeof body !== 'object') return [];
  const doc = body as {
    info?: { title?: string; description?: string };
    servers?: Array<{ url?: string }>;
    paths?: Record<string, Record<string, Record<string, unknown>>>;
  };
  const serverUrl = doc.servers?.find((server) => typeof server.url === 'string')?.url ?? new URL(pageUrl).origin;
  const rows: ImportRow[] = [];
  const paths = doc.paths ?? {};
  for (const [path, item] of Object.entries(paths)) {
    if (!item || typeof item !== 'object') continue;
    for (const method of ['get', 'post', 'put', 'delete', 'head']) {
      const operation = item[method];
      if (!operation || typeof operation !== 'object') continue;
      const paymentInfo = operation['x-payment-info'];
      if (!paymentInfo || typeof paymentInfo !== 'object') continue;
      let endpointUrl: string;
      try {
        endpointUrl = new URL(path, serverUrl.endsWith('/') ? serverUrl : `${serverUrl}/`).toString();
      } catch {
        continue;
      }
      if (urlIsForbiddenSource(endpointUrl)) continue;
      try {
        const endpoint = new URL(endpointUrl);
        if (endpoint.origin !== new URL(pageUrl).origin) continue;
        if (/[{}]|%7[bd]/i.test(endpoint.pathname)) continue;
      } catch { continue; }
      const payment = paymentFrom(paymentInfo as Record<string, unknown>, paymentInfo as Record<string, unknown>);
      rows.push(baseRow({
        endpointUrl,
        method: method.toUpperCase(),
        name: stringField(operation, ['summary', 'operationId']) ?? doc.info?.title ?? null,
        description: stringField(operation, ['description']) ?? doc.info?.description ?? null,
        category: Array.isArray(operation.tags) && typeof operation.tags[0] === 'string' ? operation.tags[0] : null,
        ...payment,
        source: 'origin_file',
        sourceLicense: 'Public',
        sourceUrl: pageUrl,
        hasOpenapi: true,
      }));
    }
  }
  return rows;
}

export interface FirstPartyInput {
  endpointUrl: string;
  method?: string;
  name?: string;
  description?: string;
  category?: string;
  priceUsd?: string;
  price?: string;
  priceAtomic?: string;
  asset?: string;
  network?: string;
  payTo?: string;
  scheme?: string;
  verified402?: boolean;
  x402Version?: string;
  sponsored?: boolean;
  operatorType?: string;
  email?: string;
  contactEmail?: string;
}

export function toFirstPartyRow(input: FirstPartyInput): ImportRow {
  const priceUsd = input.priceUsd ?? input.price ?? null;
  const asset = input.asset ? input.asset.toUpperCase() : null;
  const priceAtomic = input.priceAtomic && /^\d+$/.test(input.priceAtomic)
    ? input.priceAtomic
    : priceToAtomic(priceUsd, asset, input.network ?? null);
  return {
    endpointUrl: input.endpointUrl.trim(),
    method: (input.method || 'GET').toUpperCase(),
    name: input.name ?? null,
    description: input.description ?? null,
    category: input.category ?? null,
    priceUsd,
    priceAtomic,
    asset,
    network: normalizeNetwork(input.network ?? null),
    payTo: normalizePayTo(input.payTo ?? null),
    scheme: input.scheme ?? null,
    x402Version: input.x402Version ?? null,
    source: 'first_party',
    sourceLicense: 'Public',
    sourceUrl: 'https://paidbybots.com',
    operatorType: 'first_party',
    claimed: true,
    sponsored: false,
    verified402: input.verified402 === true,
    hasOpenapi: false,
    hasWellKnownX402: false,
    hasLlmsTxt: false,
  };
}

export function map402IndexService(record: Record<string, unknown>): ImportRow | null {
  if (provenanceIsForbidden(record.source)) return null;
  const endpointUrl = endpointUrlFrom(record, null);
  if (!endpointUrl || urlIsForbiddenSource(endpointUrl)) return null;
  const payment = paymentFrom(record, record);
  return baseRow({
    endpointUrl,
    method: (stringField(record, ['http_method', 'method']) ?? 'GET').toUpperCase(),
    name: stringField(record, ['name', 'title']) ?? slugName(endpointUrl),
    description: stringField(record, ['description']),
    category: stringField(record, ['category']),
    ...payment,
    x402Version: stringField(record, ['x402_version', 'x402Version', 'version']),
    source: '402_index',
    sourceLicense: 'Public',
    sourceUrl: 'https://402index.io/api-docs',
  });
}

export function mapTrustIndexRow(record: Record<string, unknown>): ImportRow | null {
  if (stringField(record, ['verdict']) === 'no_go') return null;
  const endpointUrl = endpointUrlFrom(record, null);
  if (!endpointUrl || urlIsForbiddenSource(endpointUrl)) return null;
  const payment = paymentFrom(record, record);
  return baseRow({
    endpointUrl,
    method: (stringField(record, ['method', 'http_method']) ?? 'GET').toUpperCase(),
    name: stringField(record, ['name', 'title']) ?? slugName(endpointUrl),
    description: stringField(record, ['description']),
    category: stringField(record, ['category']),
    ...payment,
    source: 'trust_index',
    sourceLicense: 'CC BY 4.0',
    sourceUrl: 'https://huggingface.co/datasets/x402Fizzl/x402-trust-index',
  });
}
