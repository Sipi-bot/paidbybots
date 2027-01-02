import axios from 'axios';
import { ProbeBlockedError, ProbeBudgetError, safeProbeRequest } from '@/lib/probe-transport';
import { isKaspaAddress, isKaspaNetwork, kaspaAddressMatchesNetwork } from '@/lib/kaspa-address';
import { atomicToDecimal, isBscUsdcAsset } from '@/lib/payment-display';
import { isPrivateOrLocalUrl } from '@/lib/ssrf';

export interface X402PaymentRequirements {
  price: string;
  priceAtomic: string;
  asset: string;
  network: string;
  payTo: string;
}

export type ProbeStatus = 'valid' | 'invalid' | 'error' | 'testnet' | 'solana';

export type ProbeTransport = 'GET' | 'POST' | 'mcp-jsonrpc';

export const PROBE_TIMEOUT_MS = 10_000;

export type ProbeOptions = {
  listingKind?: string | null;
  category?: string | null;
};

export type ProbeFailure =
  | 'deployment_disabled'
  | 'solana_only'
  | 'incomplete_v1'
  | 'no_402'
  | 'private_url'
  | 'unparsed_402';

export interface PaymentOption {
  family: 'evm' | 'solana' | 'kaspa';
  price: string;
  priceAtomic: string;
  asset: string;
  network: string;
  payTo: string;
  testnet: boolean;
  /** Complete non-testnet terms. Directory rows accept EVM or Kaspa mainnet. */
  verifies: boolean;
}

export interface ProbeResult {
  success: boolean;
  status: ProbeStatus;
  message: string;
  paymentRequirements?: X402PaymentRequirements;
  x402Version?: string;
  options?: PaymentOption[];
  /** resource.description from the seller's own 402 (v2 header or body), trimmed and capped at 500 chars. */
  challengeDescription?: string;
  /** accepts[].scheme of the selected payment option, as the seller declares it (e.g. "exact"). */
  scheme?: string;
  methodUsed?: ProbeTransport;
  httpStatus?: number;
  postOnly?: boolean;
  failureClass?: ProbeFailure | null;
  /** Original challenge received from the seller, sanitized and capped. */
  rawChallenge?: RawChallenge;
}

export interface RawChallenge {
  /** Original PAYMENT-REQUIRED header, when the seller sent one. */
  payment_required: string | null;
  /** Original challenge body, used only when there was no PAYMENT-REQUIRED header. */
  body: string | null;
  truncated: boolean;
}

const RAW_CHALLENGE_LIMIT = 4096;

function cleanChallengeText(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '');
}

function sanitizeChallenge(item: unknown, depth: number): unknown {
  if (depth > 32) return null;
  if (typeof item === 'string') return cleanChallengeText(item);
  if (Array.isArray(item)) return item.map((child) => sanitizeChallenge(child, depth + 1));
  if (item && typeof item === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(item as Record<string, unknown>)) {
      Object.defineProperty(out, cleanChallengeText(key), {
        value: sanitizeChallenge(child, depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  return item;
}

function capUtf8(text: string): { text: string; truncated: boolean } {
  const buf = Buffer.from(text, 'utf8');
  if (buf.length <= RAW_CHALLENGE_LIMIT) return { text, truncated: false };
  return { text: buf.subarray(0, RAW_CHALLENGE_LIMIT).toString('utf8').replace(/\uFFFD$/, ''), truncated: true };
}

export function captureRawChallenge(body: unknown, header: string | undefined): RawChallenge | undefined {
  try {
    if (header) {
      let value = cleanChallengeText(header).replace(/[\r\n\t]/g, '');
      try {
        const decoded = Buffer.from(value, 'base64').toString('utf8');
        const parsed = JSON.parse(decoded) as unknown;
        const original = JSON.stringify(parsed);
        const safe = JSON.stringify(sanitizeChallenge(parsed, 0));
        if (original !== safe) value = Buffer.from(safe, 'utf8').toString('base64');
      } catch {
        // Not base64 JSON; the sanitized header text is returned.
      }
      const capped = capUtf8(value);
      return { payment_required: capped.text, body: null, truncated: capped.truncated };
    }
    if (body === undefined || body === null) return undefined;
    let text: string | undefined;
    if (typeof body === 'string') {
      text = cleanChallengeText(body);
      try {
        text = JSON.stringify(sanitizeChallenge(JSON.parse(body) as unknown, 0));
      } catch {
        // Plain text body.
      }
    } else {
      text = JSON.stringify(sanitizeChallenge(body, 0));
    }
    if (typeof text !== 'string') return undefined;
    const capped = capUtf8(text);
    return { payment_required: null, body: capped.text, truncated: capped.truncated };
  } catch {
    return undefined;
  }
}

/**
 * Converts atomic amount to decimal string using asset decimals.
 * Unknown assets stay in atomic units instead of assuming USDC's 6 decimals.
 */
function convertAtomicAmount(atomicAmount: string, asset: string, network?: string): string {
  return atomicToDecimal(atomicAmount, asset, network ?? '');
}

const USDC_ADDRESSES = new Set([
  '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  '0x036cbd53842c5426634e7929541ec2318f3dcf7e',
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
  '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
  '0x0b2c639c533813f4aa9d7837caf62653d097ff85',
  'epjfwdd5aufqssqem2qn1xzybapc8g4weggkzwytdt1v',
]);

const TESTNET_CHAIN_IDS = new Set([
  '5', '97', '300', '420', '80001', '80002', '84531', '84532', '43113', '44787',
  '59141', '17000', '560048', '421613', '421614', '534351', '11142220', '11155111',
  '11155420', '168587773',
]);

export function isEvmAddress(value: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(value);
}

export function isSolanaAddress(value: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}

export function isSolanaNetwork(network: string): boolean {
  return network.trim().toLowerCase().includes('solana');
}

export { isKaspaAddress, isKaspaNetwork, kaspaAddressMatchesNetwork };

export function isDeploymentDisabled(body: unknown, headers: Record<string, unknown> | undefined): boolean {
  const blob = `${typeof body === 'string' ? body : JSON.stringify(body ?? '')} ${JSON.stringify(headers ?? {})}`;
  return /DEPLOYMENT_DISABLED/i.test(blob) || /deployment (?:has been |is )?disabled/i.test(blob);
}

export function isTestnetNetwork(network: string): boolean {
  const value = network.trim().toLowerCase();
  if (/sepolia|goerli|holesky|hoodi|amoy|mumbai|fuji|testnet|devnet|alfajores|chapel|rinkeby|ropsten|kovan|mocha|bartio/.test(value)) {
    return true;
  }
  const chainId = value.match(/^(?:eip155:)?(\d+)$/)?.[1];
  return chainId ? TESTNET_CHAIN_IDS.has(chainId) : false;
}

export function isBaseMainnet(network: string): boolean {
  if (isTestnetNetwork(network)) return false;
  const value = network.trim().toLowerCase();
  return value === 'base' || value === 'base-mainnet' || value === 'eip155:8453' || value === '8453';
}

function isUsdcAsset(asset: string): boolean {
  const value = asset.trim().toLowerCase();
  return value === 'usdc' || value === 'usd coin' || value === 'usdc.base' || USDC_ADDRESSES.has(value);
}

function integerAmount(accept: { maxAmountRequired?: unknown; amount?: unknown }): string | null {
  const raw = accept.maxAmountRequired ?? accept.amount;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) return String(raw);
  if (typeof raw === 'string' && /^\d+$/.test(raw)) return raw;
  return null;
}

export type AcceptSelection =
  | { kind: 'ok'; terms: X402PaymentRequirements & { testnet: boolean } }
  | { kind: 'solana'; terms: X402PaymentRequirements & { testnet: boolean } }
  | { kind: 'bad_payto' }
  | { kind: 'none' };

type AcceptRecord = {
  network?: unknown;
  asset?: unknown;
  payTo?: unknown;
  pay_to?: unknown;
  maxAmountRequired?: unknown;
  amount?: unknown;
  scheme?: unknown;
};

const optionSchemes = new WeakMap<PaymentOption, string>();

function readAccept(entry: unknown): AcceptRecord | null {
  if (!entry || typeof entry !== 'object') return null;
  return entry as AcceptRecord;
}

export function listPaymentOptions(accepts: unknown[]): PaymentOption[] {
  const options: PaymentOption[] = [];
  for (const entry of accepts) {
    const accept = readAccept(entry);
    if (!accept) continue;
    const network = typeof accept.network === 'string' ? accept.network.trim() : '';
    const assetRaw = typeof accept.asset === 'string' ? accept.asset.trim() : '';
    const payRaw = typeof accept.payTo === 'string' ? accept.payTo : typeof accept.pay_to === 'string' ? accept.pay_to : '';
    const payTo = payRaw.trim();
    const atomic = integerAmount(accept);
    const solana = isSolanaAddress(payTo) && (network === '' || isSolanaNetwork(network));
    const evm = isEvmAddress(payTo);
    const kaspa = Boolean(network) && kaspaAddressMatchesNetwork(payTo, network);
    if (!solana && !evm && !kaspa) continue;
    const family = evm ? 'evm' : kaspa ? 'kaspa' : 'solana';
    const usdc = assetRaw ? isUsdcAsset(assetRaw) || isBscUsdcAsset(assetRaw) : false;
    const asset = usdc ? 'USDC' : assetRaw;
    const testnet = network ? isTestnetNetwork(network) : false;
    const complete = Boolean(network && asset && atomic && payTo);
    const option: PaymentOption = {
      family,
      price: atomic && asset ? convertAtomicAmount(atomic, isBscUsdcAsset(assetRaw) ? assetRaw : asset, network) : '',
      priceAtomic: atomic ?? '',
      asset,
      network: network.toLowerCase(),
      payTo: family === 'evm' ? payTo.toLowerCase() : payTo,
      testnet,
      verifies: complete && !testnet,
    };
    optionSchemes.set(option, typeof accept.scheme === 'string' ? accept.scheme.trim() : '');
    options.push(option);
  }
  return dedupePaymentOptions(options);
}

/** The same accepts[] is often served in both the PAYMENT-REQUIRED header and the JSON body. */
export function dedupePaymentOptions(options: PaymentOption[]): PaymentOption[] {
  const seen = new Set<string>();
  const unique: PaymentOption[] = [];
  for (const option of options) {
    const key = JSON.stringify([option.family, option.network, option.asset.toLowerCase(), option.payTo, option.priceAtomic, optionSchemes.get(option) ?? '']);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(option);
  }
  return unique;
}

/** Pick any complete EVM accept. Base USDC wins, then other Base terms, then other mainnets. */
export function selectAccept(accepts: unknown[]): AcceptSelection {
  const candidates: Array<X402PaymentRequirements & { testnet: boolean; score: number }> = [];
  let sawBadPayTo = false;
  for (const entry of accepts) {
    if (!entry || typeof entry !== 'object') continue;
    const accept = entry as {
      network?: unknown;
      asset?: unknown;
      payTo?: unknown;
      pay_to?: unknown;
      maxAmountRequired?: unknown;
      amount?: unknown;
    };
    const network = typeof accept.network === 'string' ? accept.network.trim() : '';
    const assetRaw = typeof accept.asset === 'string' ? accept.asset.trim() : '';
    const payRaw = typeof accept.payTo === 'string' ? accept.payTo : typeof accept.pay_to === 'string' ? accept.pay_to : '';
    const payTo = payRaw.trim();
    const atomic = integerAmount(accept);
    const solanaShaped = isSolanaAddress(payTo) && (network === '' || isSolanaNetwork(network));
    const kaspaShaped = Boolean(network) && kaspaAddressMatchesNetwork(payTo, network);
    if (payTo && !isEvmAddress(payTo) && !solanaShaped && !kaspaShaped) sawBadPayTo = true;
    if (!network || !assetRaw || !atomic || !isEvmAddress(payTo)) continue;
    const testnet = isTestnetNetwork(network);
    const usdc = isUsdcAsset(assetRaw) || isBscUsdcAsset(assetRaw);
    const base = isBaseMainnet(network);
    const asset = usdc ? 'USDC' : assetRaw;
    const score = testnet ? 0 : base && usdc ? 3 : base ? 2 : 1;
    candidates.push({
      price: convertAtomicAmount(atomic, isBscUsdcAsset(assetRaw) ? assetRaw : asset, network),
      priceAtomic: atomic,
      asset,
      network: network.toLowerCase(),
      payTo: payTo.toLowerCase(),
      testnet,
      score,
    });
  }
  if (candidates.length === 0) {
    const kaspa = listPaymentOptions(accepts).find(
      (option) => option.family === 'kaspa' && option.network && option.asset && option.priceAtomic && option.payTo
    );
    if (kaspa) {
      return {
        kind: 'ok',
        terms: {
          price: kaspa.price,
          priceAtomic: kaspa.priceAtomic,
          asset: kaspa.asset,
          network: kaspa.network,
          payTo: kaspa.payTo,
          testnet: kaspa.testnet,
        },
      };
    }
    const solana = listPaymentOptions(accepts).find((option) => option.family === 'solana' && option.verifies);
    if (solana) {
      return {
        kind: 'solana',
        terms: {
          price: solana.price,
          priceAtomic: solana.priceAtomic,
          asset: solana.asset,
          network: solana.network,
          payTo: solana.payTo,
          testnet: false,
        },
      };
    }
    return sawBadPayTo ? { kind: 'bad_payto' } : { kind: 'none' };
  }
  candidates.sort((left, right) => right.score - left.score);
  const best = candidates[0];
  return {
    kind: 'ok',
    terms: {
      price: best.price,
      priceAtomic: best.priceAtomic,
      asset: best.asset,
      network: best.network,
      payTo: best.payTo,
      testnet: best.testnet,
    },
  };
}

export function parseX402Body(body: unknown): AcceptSelection {
  if (!body || typeof body !== 'object') return { kind: 'none' };
  const accepts = (body as { accepts?: unknown }).accepts;
  if (!Array.isArray(accepts) || accepts.length === 0) return { kind: 'none' };
  return selectAccept(accepts);
}

export function parseX402V2Header(header: string): AcceptSelection {
  try {
    const decoded = Buffer.from(header, 'base64').toString('utf-8');
    return parseX402Body(JSON.parse(decoded));
  } catch {
    return { kind: 'none' };
  }
}

export function paymentRequiredHeader(headers: unknown): string | undefined {
  if (!headers || typeof headers !== 'object') return undefined;
  const record = headers as Record<string, unknown>;
  const value = record['payment-required'] ?? record['PAYMENT-REQUIRED'];
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function resultFromSelection(selection: AcceptSelection, method: string, version: 'v1' | 'v2'): ProbeResult | null {
  if (selection.kind === 'bad_payto') {
    return {
      success: false,
      status: 'invalid',
      message: `Invalid payTo address format in ${version === 'v2' ? 'PAYMENT-REQUIRED header' : 'x402 body'}`,
    };
  }
  if (selection.kind === 'solana') {
    const paymentRequirements: X402PaymentRequirements = {
      price: selection.terms.price,
      priceAtomic: selection.terms.priceAtomic,
      asset: selection.terms.asset,
      network: selection.terms.network,
      payTo: selection.terms.payTo,
    };
    return {
      success: false,
      status: 'solana',
      message: `Solana x402 terms on ${paymentRequirements.network} verify as a payment option (${method}). The main directory lists EVM mainnet terms.`,
      paymentRequirements,
      x402Version: version,
      failureClass: 'solana_only',
    };
  }
  if (selection.kind !== 'ok') return null;
  const { testnet, ...paymentRequirements } = selection.terms;
  if (testnet) {
    return {
      success: false,
      status: 'testnet',
      message: `x402 terms are on testnet ${paymentRequirements.network} and are excluded from the main directory (${method})`,
      paymentRequirements,
      x402Version: version,
    };
  }
  return {
    success: true,
    status: 'valid',
    message: `Valid x402 ${version} endpoint (${method})`,
    paymentRequirements,
    x402Version: version,
  };
}

/**
 * Probes an endpoint to check if it returns a valid HTTP 402 response
 * Supports x402 v1 (JSON body) and v2 (PAYMENT-REQUIRED header)
 * Tries both GET and POST methods
 * Includes SSRF protection
 */
export function acceptsFrom(body: unknown, header: string | undefined): unknown[] {
  const lists: unknown[] = [];
  if (header) {
    try {
      const decoded = JSON.parse(Buffer.from(header, 'base64').toString('utf-8')) as { accepts?: unknown };
      if (Array.isArray(decoded.accepts)) lists.push(...decoded.accepts);
    } catch {
      // Ignore a header that is not base64 JSON. The body may still parse.
    }
  }
  if (body && typeof body === 'object' && Array.isArray((body as { accepts?: unknown }).accepts)) {
    lists.push(...(body as { accepts: unknown[] }).accepts);
  }
  return lists;
}

export function withTransport(
  result: ProbeResult,
  extras: { options: PaymentOption[]; method: ProbeTransport; httpStatus: number }
): ProbeResult {
  return {
    ...result,
    options: extras.options,
    methodUsed: extras.method,
    httpStatus: extras.httpStatus,
    postOnly: extras.method === 'POST',
    failureClass: result.failureClass ?? null,
  };
}

export function evaluateX402Challenge(
  body: unknown,
  header: string | undefined,
  method: string
): { result: ProbeResult | null; options: PaymentOption[] } {
  const evaluated = evaluateChallengeInner(body, header, method);
  if (evaluated.result) {
    const rawChallenge = captureRawChallenge(body, header);
    if (rawChallenge) evaluated.result = { ...evaluated.result, rawChallenge };
    const description = challengeDescription(body, header);
    if (description) evaluated.result = { ...evaluated.result, challengeDescription: description };
    const scheme = selectedScheme(evaluated.options, evaluated.result.paymentRequirements);
    if (scheme) evaluated.result = { ...evaluated.result, scheme };
  }
  return evaluated;
}

function evaluateChallengeInner(
  body: unknown,
  header: string | undefined,
  method: string
): { result: ProbeResult | null; options: PaymentOption[] } {
  const options = listPaymentOptions(acceptsFrom(body, header));
  if (header) {
    const parsed = resultFromSelection(parseX402V2Header(header), method, 'v2');
    if (parsed) return { result: parsed, options };
  }
  if (body && typeof body === 'object') {
    const declared = (body as { x402Version?: unknown }).x402Version;
    const version = declared === 2 || declared === '2' || declared === '2.0' || declared === 'v2' ? 'v2' : 'v1';
    const parsed = resultFromSelection(parseX402Body(body), method, version);
    if (parsed) return { result: parsed, options };
  }
  return { result: null, options };
}


export interface PublishedUnpaidProbe {
  body: unknown;
  headers: Record<string, string>;
}

const PUBLISHED_PROBE_HEADER_ALLOWLIST = new Set([
  'accept',
  'content-type',
  'x-aun-test',
  'x-probe',
  'x-test',
]);

function normalizedUrl(value: string): string | null {
  try {
    const url = new URL(value);
    url.hash = '';
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
    return url.toString();
  } catch {
    return null;
  }
}

function sanitizePublishedProbeHeaders(value: unknown): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return headers;
  for (const [name, raw] of Object.entries(value as Record<string, unknown>)) {
    const key = name.trim().toLowerCase();
    if (!PUBLISHED_PROBE_HEADER_ALLOWLIST.has(key)) continue;
    if (typeof raw !== 'string' || raw.length > 200 || /[\r\n]/.test(raw)) continue;
    headers[key] = raw;
  }
  return headers;
}

function readPublishedUnpaidProbe(
  value: unknown,
  endpointUrl: string,
  parentPath: string | null
): PublishedUnpaidProbe | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const probe = value as Record<string, unknown>;
  const method = typeof probe.method === 'string' ? probe.method.trim().toUpperCase() : 'POST';
  if (method !== 'POST') return null;
  if (probe.authorizes_payment === true || probe.automatic_purchase === true) return null;
  if (probe.expected_status !== undefined && probe.expected_status !== 402) return null;
  if (!('body' in probe) || probe.body === undefined) return null;
  let bodySize = 0;
  try {
    bodySize = JSON.stringify(probe.body).length;
  } catch {
    return null;
  }
  if (bodySize === 0 || bodySize > 65_536) return null;

  const endpoint = normalizedUrl(endpointUrl);
  const probeUrl = typeof probe.url === 'string' ? normalizedUrl(probe.url) : null;
  let parentUrl: string | null = null;
  if (parentPath) {
    try {
      parentUrl = normalizedUrl(new URL(parentPath, endpointUrl).toString());
    } catch {
      parentUrl = null;
    }
  }
  if (!endpoint || (probeUrl !== endpoint && parentUrl !== endpoint)) return null;
  if (probeUrl && new URL(probeUrl).origin !== new URL(endpoint).origin) return null;

  return {
    body: probe.body,
    headers: sanitizePublishedProbeHeaders(probe.headers),
  };
}

/**
 * Finds a seller-published synthetic unpaid probe for this exact endpoint.
 * The probe body is used only to elicit an unpaid HTTP 402 quote. Payment,
 * authorization and cookie headers from a discovery document are never sent.
 */
export function findPublishedUnpaidProbe(document: unknown, endpointUrl: string): PublishedUnpaidProbe | null {
  let visited = 0;
  const visit = (value: unknown, parentPath: string | null, depth: number): PublishedUnpaidProbe | null => {
    if (depth > 8 || visited > 5_000 || !value || typeof value !== 'object') return null;
    visited += 1;
    if (Array.isArray(value)) {
      for (const entry of value) {
        const found = visit(entry, parentPath, depth + 1);
        if (found) return found;
      }
      return null;
    }
    const record = value as Record<string, unknown>;
    const ownPath =
      typeof record.url === 'string' ? record.url : typeof record.path === 'string' ? record.path : parentPath;
    if ('unpaid_probe' in record) {
      const found = readPublishedUnpaidProbe(record.unpaid_probe, endpointUrl, ownPath);
      if (found) return found;
    }
    for (const entry of Object.values(record)) {
      const found = visit(entry, ownPath, depth + 1);
      if (found) return found;
    }
    return null;
  };
  return visit(document, null, 0);
}

export function publishedProbeDocumentUrls(document: unknown, endpointUrl: string): string[] {
  const origin = new URL(endpointUrl).origin;
  const urls = new Set<string>();
  let visited = 0;
  const visit = (value: unknown, depth: number) => {
    if (depth > 8 || visited > 5_000) return;
    visited += 1;
    if (typeof value === 'string') {
      for (const match of value.matchAll(/https?:\/\/[^\s"'<>]+/g)) {
        try {
          const candidate = new URL(match[0].replace(/[),.;]+$/, ''));
          if (candidate.origin !== origin) continue;
          if (!/(?:x402-)?input-contracts/i.test(candidate.pathname)) continue;
          candidate.hash = '';
          urls.add(candidate.toString());
        } catch {
          // Ignore malformed URLs in seller instructions.
        }
      }
      return;
    }
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry, depth + 1);
      return;
    }
    for (const entry of Object.values(value as Record<string, unknown>)) visit(entry, depth + 1);
  };
  visit(document, 0);
  return [...urls].slice(0, 2);
}

async function fetchPublishedProbeDocument(url: string): Promise<unknown | null> {
  try {
    const response = await safeProbeRequest({
      method: 'GET',
      url,
      validateStatus: (status) => status === 200,
      timeout: 5_000,
      maxContentLength: 1024 * 1024,
      maxBodyLength: 1024 * 1024,
      maxRedirects: 0,
      headers: {
        'User-Agent': 'PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)',
        Accept: 'application/json',
      },
    });
    return response.data && typeof response.data === 'object' ? response.data : null;
  } catch {
    return null;
  }
}

async function probePublishedUnpaidExample(
  url: string
): Promise<{ result: ProbeResult | null; note: string | null }> {
  const origin = new URL(url).origin;
  const queue = [`${origin}/.well-known/x402.json`];
  const seen = new Set<string>();
  while (queue.length > 0 && seen.size < 3) {
    const documentUrl = queue.shift() as string;
    if (seen.has(documentUrl)) continue;
    seen.add(documentUrl);
    const document = await fetchPublishedProbeDocument(documentUrl);
    if (!document) continue;
    const published = findPublishedUnpaidProbe(document, url);
    if (published) {
      try {
        const response = await safeProbeRequest({
          method: 'POST',
          url,
          data: published.body,
          validateStatus: () => true,
          timeout: PROBE_TIMEOUT_MS,
          maxContentLength: 1024 * 1024,
          maxBodyLength: 1024 * 1024,
          maxRedirects: 5,
          headers: {
            'User-Agent': 'PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)',
            Accept: 'application/json, */*',
            'Content-Type': 'application/json',
            ...published.headers,
          },
        });
        if (response.status !== 402) {
          return {
            result: null,
            note: `published unpaid_probe returned HTTP ${response.status}`,
          };
        }
        const paymentHeader = paymentRequiredHeader(response.headers);
        if (isDeploymentDisabled(response.data, response.headers as Record<string, unknown>)) {
          return {
            result: {
              success: false,
              status: 'invalid',
              message: 'HTTP 402 is a disabled deployment, not an x402 payment requirement',
              failureClass: 'deployment_disabled',
              methodUsed: 'POST',
              httpStatus: 402,
              postOnly: true,
            },
            note: null,
          };
        }
        const evaluated = evaluateX402Challenge(response.data, paymentHeader, 'POST');
        if (evaluated.result) {
          return {
            result: withTransport(evaluated.result, {
              options: evaluated.options,
              method: 'POST',
              httpStatus: 402,
            }),
            note: null,
          };
        }
        return {
          result: {
            success: false,
            status: 'invalid',
            message: 'HTTP 402 returned but no valid x402 v1/v2 payment requirements found',
            options: evaluated.options,
            methodUsed: 'POST',
            httpStatus: 402,
            postOnly: true,
            failureClass:
              response.data && typeof response.data === 'object' ? 'incomplete_v1' : 'unparsed_402',
          },
          note: null,
        };
      } catch (error) {
        if (error instanceof ProbeBlockedError || error instanceof ProbeBudgetError) throw error;
        return { result: null, note: 'published unpaid_probe request failed' };
      }
    }
    for (const candidate of publishedProbeDocumentUrls(document, url)) {
      if (!seen.has(candidate)) queue.push(candidate);
    }
  }
  return { result: null, note: null };
}

export async function probeX402Endpoint(url: string, probeOptions?: ProbeOptions): Promise<ProbeResult> {
  if (isPrivateOrLocalUrl(url)) {
    return {
      success: false,
      status: 'invalid',
      message: 'URL targets private or local network (not allowed)',
      failureClass: 'private_url',
    };
  }

  let getSnapshot: { status: number; data: unknown; headers: unknown } | null = null;
  let postSnapshot: { status: number; data: unknown; headers: unknown } | null = null;

  for (const method of ['GET', 'POST'] as const) {
    try {
      const response = await safeProbeRequest({
        method,
        url,
        validateStatus: (status) => true,
        timeout: PROBE_TIMEOUT_MS,
        maxContentLength: 1024 * 1024,
        maxBodyLength: 1024 * 1024,
        maxRedirects: 5,
        headers: {
          'User-Agent': 'PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)',
          Accept: 'application/json, */*',
        },
      });

      if (response.status !== 402) {
        const snapshot = { status: response.status, data: response.data, headers: response.headers };
        if (method === 'GET') {
          getSnapshot = snapshot;
          continue;
        }
        postSnapshot = snapshot;
        const no402: ProbeResult = {
          success: false,
          status: 'invalid',
          message: `Expected HTTP 402, got ${response.status} (tried GET and POST)`,
          failureClass: 'no_402',
          methodUsed: method,
          httpStatus: response.status,
          postOnly: true,
        };
        if ([400, 405, 422].includes(response.status)) {
          const published = await probePublishedUnpaidExample(url);
          if (published.result) return published.result;
          if (published.note) no402.message = `${no402.message}; ${published.note}`;
        }
        // Dynamic import breaks the cycle: the MCP probe reuses challenge parsing from this module.
        const { looksLikeMcpEndpoint, probeMcpX402Endpoint } = await import('@/lib/mcp-x402-probe');
        if (looksLikeMcpEndpoint(url, [getSnapshot, postSnapshot], probeOptions)) {
          const mcp = await probeMcpX402Endpoint(url);
          if (mcp) return mcp;
          return {
            ...no402,
            message: `${no402.message}; MCP JSON-RPC tools/call returned no x402 challenge`,
          };
        }
        return no402;
      }

      const paymentHeader = paymentRequiredHeader(response.headers);
      if (isDeploymentDisabled(response.data, response.headers as Record<string, unknown>)) {
        return {
          success: false,
          status: 'invalid',
          message: 'HTTP 402 is a disabled deployment, not an x402 payment requirement',
          failureClass: 'deployment_disabled',
          methodUsed: method,
          httpStatus: 402,
          postOnly: method === 'POST',
        };
      }

      const evaluated = evaluateX402Challenge(response.data, paymentHeader, method);
      if (evaluated.result) return withTransport(evaluated.result, { options: evaluated.options, method, httpStatus: 402 });
      const options = evaluated.options;

      const incomplete = response.data && typeof response.data === 'object';
      return {
        success: false,
        status: 'invalid',
        message: 'HTTP 402 returned but no valid x402 v1/v2 payment requirements found',
        options,
        methodUsed: method,
        httpStatus: 402,
        postOnly: method === 'POST',
        failureClass: incomplete ? 'incomplete_v1' : 'unparsed_402',
      };
    } catch (error) {
      if (error instanceof ProbeBlockedError) {
        return {
          success: false,
          status: 'invalid',
          message: 'URL or redirect targets private or local network (not allowed)',
          failureClass: 'private_url',
        };
      }
      if (error instanceof ProbeBudgetError) {
        return { success: false, status: 'error', message: error.message };
      }
      if (method === 'GET') continue;
      if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNABORTED') {
          return { success: false, status: 'error', message: 'Request timeout (10s)' };
        }
        if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
          return { success: false, status: 'error', message: 'Could not connect to endpoint' };
        }
      }
      return {
        success: false,
        status: 'error',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
      };
    }
  }

  return {
    success: false,
    status: 'error',
    message: 'Failed to probe endpoint',
  };
}

/**
 * Checks if a transaction hash has already been used
 */
async function isTransactionUsed(prisma: any, txHash: string): Promise<boolean> {
  const existing = await prisma.listing.findFirst({
    where: {
      featuredPaidTx: txHash.toLowerCase(),
    },
  });
  return !!existing;
}

/**
 * Verifies a USDC payment on Base blockchain
 * Checks the transaction receipt and parses USDC Transfer logs
 */
export async function verifyFeaturedPayment(
  txHash: string,
  expectedPayTo: string,
  expectedAmount: string,
  prisma?: any
): Promise<{ valid: boolean; message: string }> {
  if (!txHash || !/^0x[a-fA-F0-9]{64}$/i.test(txHash)) {
    return {
      valid: false,
      message: 'Invalid transaction hash format',
    };
  }

  // Check if transaction hash already used (if prisma provided)
  if (prisma) {
    const used = await isTransactionUsed(prisma, txHash);
    if (used) {
      return {
        valid: false,
        message: 'Transaction hash has already been used',
      };
    }
  }

  try {
    const { createPublicClient, http, parseAbiItem, encodeEventTopics } = await import('viem');
    const { base } = await import('viem/chains');

    // Use public RPC for Base
    const client = createPublicClient({
      chain: base,
      transport: http('https://mainnet.base.org'),
    });

    // Get transaction receipt
    const receipt = await client.getTransactionReceipt({
      hash: txHash as `0x${string}`,
    });

    // Check if transaction succeeded
    if (receipt.status !== 'success') {
      return {
        valid: false,
        message: 'Transaction failed on-chain',
      };
    }

    // USDC on Base address
    const USDC_ADDRESS = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';

    // Parse Transfer event: Transfer(address indexed from, address indexed to, uint256 value)
    const transferEvent = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)');
    const transferTopic = encodeEventTopics({
      abi: [transferEvent],
      eventName: 'Transfer',
    })[0];

    // Find USDC Transfer log
    const logs = receipt.logs.filter(
      (log) =>
        log.address.toLowerCase() === USDC_ADDRESS.toLowerCase() &&
        log.topics[0] === transferTopic
    );

    if (logs.length === 0) {
      return {
        valid: false,
        message: 'No USDC transfer found in transaction',
      };
    }

    // Parse the last transfer log (facilitators may create multiple transfers)
    const lastLog = logs[logs.length - 1];
    
    // Decode topics: [event signature, from, to]
    const to = `0x${lastLog.topics[2]?.slice(-40)}`.toLowerCase();
    const normalizedExpectedPayTo = expectedPayTo.toLowerCase();

    if (to !== normalizedExpectedPayTo) {
      return {
        valid: false,
        message: `Payment sent to wrong address. Expected ${normalizedExpectedPayTo}, got ${to}`,
      };
    }

    // Decode value from data (uint256)
    const value = BigInt(lastLog.data);
    
    // Convert expected amount to atomic units (USDC has 6 decimals)
    const expectedAtomicAmount = BigInt(Math.floor(parseFloat(expectedAmount) * 1_000_000));

    if (value < expectedAtomicAmount) {
      const actualAmount = Number(value) / 1_000_000;
      return {
        valid: false,
        message: `Payment amount too small. Expected ${expectedAmount} USDC, got ${actualAmount} USDC`,
      };
    }

    return {
      valid: true,
      message: 'Payment verified on-chain',
    };
  } catch (error) {
    return {
      valid: false,
      message: error instanceof Error ? `Blockchain verification failed: ${error.message}` : 'Blockchain verification failed',
    };
  }
}

export const CHALLENGE_DESCRIPTION_LIMIT = 500;

function descriptionOf(doc: unknown): string | null {
  if (!doc || typeof doc !== 'object') return null;
  const record = doc as { resource?: unknown; description?: unknown };
  const resource = record.resource;
  const fromResource =
    resource && typeof resource === 'object' ? (resource as { description?: unknown }).description : undefined;
  const value = typeof fromResource === 'string' ? fromResource : typeof record.description === 'string' ? record.description : null;
  if (value === null) return null;
  const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
  if (!cleaned) return null;
  return cleaned.length > CHALLENGE_DESCRIPTION_LIMIT ? cleaned.slice(0, CHALLENGE_DESCRIPTION_LIMIT) : cleaned;
}

/** Seller-published description from the 402: v2 PAYMENT-REQUIRED header first, then the JSON body. */
export function challengeDescription(body: unknown, header: string | undefined): string | null {
  if (header) {
    try {
      const fromHeader = descriptionOf(JSON.parse(Buffer.from(header, 'base64').toString('utf-8')));
      if (fromHeader) return fromHeader;
    } catch {
      // Not base64 JSON.
    }
  }
  if (typeof body === 'string') {
    try {
      return descriptionOf(JSON.parse(body));
    } catch {
      return null;
    }
  }
  return descriptionOf(body);
}

/** Scheme declared on the accept that matches the selected payment terms. */
export function selectedScheme(
  options: PaymentOption[],
  terms: X402PaymentRequirements | undefined
): string | null {
  if (!terms) return null;
  const match = options.find(
    (option) =>
      option.network === terms.network &&
      option.payTo.toLowerCase() === terms.payTo.toLowerCase() &&
      option.priceAtomic === terms.priceAtomic
  );
  const scheme = match ? optionSchemes.get(match) ?? '' : '';
  return scheme && /^[a-z0-9_-]{1,40}$/i.test(scheme) ? scheme : null;
}
