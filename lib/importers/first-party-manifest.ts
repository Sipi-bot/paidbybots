import type { FetchLike } from '@/lib/importers/fetch';
import { mapWellKnownX402 } from '@/lib/importers/map';
import { IMPORT_USER_AGENT, urlIsForbiddenSource } from '@/lib/importers/policy';
import type { ImportReport, ImportRow, RequestBudget } from '@/lib/importers/types';
import {
  BASE_CHAIN_ID,
  BASE_USDC_ADDRESS,
  OPERATOR_FAST_TRACK_PAY_TO,
  PREVIOUS_OPERATOR_PAY_TO,
} from '@/lib/revshare/constants';

const BASE = `eip155:${BASE_CHAIN_ID}`;
export const FIRST_PARTY_FETCH_TIMEOUT_MS = 20_000;
export const FIRST_PARTY_MAX_BYTES = 8 * 1024 * 1024;

type Obj = Record<string, unknown>;
type BaseEntry = {
  url: string;
  method: string;
  description: string | null;
  amount: string;
  payTo: string;
};

function object(value: unknown): Obj | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Obj : null;
}

function retired(value: unknown): boolean {
  return typeof value === 'string' && value.trim().toLowerCase().startsWith('0xe30f');
}

function checkDeclaredWallets(value: Obj, label: string): void {
  for (const key of ['payTo', 'pay_to', 'payout']) {
    if (value[key] === undefined || value[key] === null) continue;
    checkWallet(value[key], label);
  }
}

function checkWallet(value: unknown, label: string): void {
  if (retired(value) || (typeof value === 'string' && value.trim().toLowerCase() === PREVIOUS_OPERATOR_PAY_TO)) {
    throw new Error(`${label}: rejected retired payTo`);
  }
  if (typeof value !== 'string' || value.trim().toLowerCase() !== OPERATOR_FAST_TRACK_PAY_TO) {
    throw new Error(`${label}: rejected payTo that is not the current operator wallet`);
  }
}

async function fetchBaseEntries(
  url: string,
  fetchImpl: FetchLike,
  budget: RequestBudget,
  report: ImportReport,
): Promise<Manifest> {
  if (urlIsForbiddenSource(url)) throw new Error('Refusing forbidden or unsafe URL');
  if (!(await budget.take())) throw new Error('request budget exhausted');
  report.requests += 1;

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const label = new URL(url).pathname;

  const load = async (): Promise<Manifest> => {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'manual',
      cache: 'no-store',
      signal: controller.signal,
      headers: { 'User-Agent': IMPORT_USER_AGENT, Accept: 'application/json' },
    });
    if (controller.signal.aborted) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error('timeout');
    }
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error(`${label}: HTTP ${response.status}`);
    }
    // content-length can be the compressed size, so the streamed bytes are counted too.
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > FIRST_PARTY_MAX_BYTES) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error(`${label}: response too large`);
    }
    if (!response.body) throw new Error(`${label}: empty response`);
    reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (controller.signal.aborted) throw new Error('timeout');
      if (done) break;
      size += value.byteLength;
      if (size > FIRST_PARTY_MAX_BYTES) throw new Error(`${label}: response too large`);
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
    let text: string | null = Buffer.concat(chunks, size).toString('utf8');
    chunks.length = 0;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`${label}: invalid JSON`);
    } finally {
      text = null;
    }
    return extractBase(parsed, url, label);
  };

  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`${label}: timeout after ${FIRST_PARTY_FETCH_TIMEOUT_MS} ms`));
      }, FIRST_PARTY_FETCH_TIMEOUT_MS);
    });
    return await Promise.race([load(), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
    controller.abort();
    if (reader) void reader.cancel().catch(() => undefined);
  }
}

type Manifest = { entries: Map<string, BaseEntry>; x402Version: string | null };

function extractBase(parsed: unknown, source: string, label: string): Manifest {
  const doc = object(parsed);
  if (!doc || !Array.isArray(doc.resources)) throw new Error(`${label}: invalid manifest structure`);
  const origin = new URL(source).origin;
  checkDeclaredWallets(doc, label);
  if (Array.isArray(doc.accepts)) {
    for (const item of doc.accepts) {
      const accept = object(item);
      if (accept) checkDeclaredWallets(accept, label);
    }
  }
  const entries = new Map<string, BaseEntry>();
  for (const item of doc.resources) {
    const resource = object(item);
    if (!resource || typeof resource.url !== 'string' || !Array.isArray(resource.accepts)) {
      throw new Error(`${label}: invalid resource`);
    }
    checkDeclaredWallets(resource, label);
    let base: Obj | null = null;
    for (const value of resource.accepts) {
      const accept = object(value);
      if (!accept) throw new Error(`${label}: invalid payment terms`);
      for (const key of ['payTo', 'pay_to', 'payout']) {
        if (retired(accept[key])) checkWallet(accept[key], label);
      }
      if (accept.network === BASE || accept.network === 'base') {
        checkWallet(accept.payTo, label);
        checkDeclaredWallets(accept, label);
        if (base) throw new Error(`${label}: duplicate Base payment terms for ${resource.url}`);
        base = accept;
      }
    }
    if (!base) continue;
    const url = resource.url;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      throw new Error(`${label}: invalid resource URL`);
    }
    if (parsedUrl.origin !== origin || urlIsForbiddenSource(url)) {
      throw new Error(`${label}: resource outside the first-party origin`);
    }
    if (entries.has(url)) throw new Error(`${label}: duplicate Base route ${url}`);
    const amount = base.amount;
    if (typeof amount !== 'string' || !/^\d+$/.test(amount)) {
      throw new Error(`${label}: invalid Base price for ${url}`);
    }
    if (typeof base.asset !== 'string' || base.asset.toLowerCase() !== BASE_USDC_ADDRESS || base.scheme !== 'exact') {
      throw new Error(`${label}: unsupported Base payment terms for ${url}`);
    }
    const description = typeof resource.description === 'string' && resource.description.trim()
      ? resource.description
      : null;
    entries.set(url, {
      url,
      method: typeof resource.method === 'string' ? resource.method : 'GET',
      description,
      amount,
      payTo: (base.payTo as string).trim().toLowerCase(),
    });
  }
  if (entries.size === 0) throw new Error(`${label}: no Base routes`);
  return { entries, x402Version: doc.x402Version !== undefined && doc.x402Version !== null ? String(doc.x402Version) : null };
}

/** Returns validated rows, or null when the whole first-party update must be skipped. */
export async function loadFirstPartyManifest(options: {
  origin: string;
  fetchImpl: FetchLike;
  budget: RequestBudget;
  report: ImportReport;
  hasLlmsTxt: boolean;
}): Promise<ImportRow[] | null> {
  const { origin, fetchImpl, budget, report, hasLlmsTxt } = options;
  try {
    const compactUrl = `${origin}/.well-known/x402`;
    const fullUrl = `${origin}/.well-known/x402.json`;
    const { entries: compact } = await fetchBaseEntries(compactUrl, fetchImpl, budget, report);
    const { entries: full, x402Version } = await fetchBaseEntries(fullUrl, fetchImpl, budget, report);
    if (compact.size !== full.size) {
      throw new Error(`Base route set mismatch: compact has ${compact.size}, full has ${full.size}`);
    }
    for (const [url, entry] of full) {
      const other = compact.get(url);
      if (!other) throw new Error(`Base route set mismatch for ${url}`);
      if (BigInt(other.amount) !== BigInt(entry.amount)) throw new Error(`Base price mismatch for ${url}`);
      if (other.payTo !== entry.payTo) throw new Error(`Base payTo mismatch for ${url}`);
    }
    compact.clear();

    // Keep the previous field behavior: categories come from the stored listing,
    // because the compact importer did not supply them.
    const resources = Array.from(full.values()).map((entry) => ({
      url: entry.url,
      method: entry.method,
      description: entry.description,
      accepts: [{
        scheme: 'exact',
        network: BASE,
        amount: entry.amount,
        asset: BASE_USDC_ADDRESS,
        payTo: entry.payTo,
      }],
    }));
    const rows = mapWellKnownX402({ resources }, fullUrl);
    if (rows.length !== full.size) throw new Error('Some Base routes could not be mapped');
    return rows.map((row) => {
      const entry = full.get(row.endpointUrl);
      if (!entry) throw new Error(`Unexpected mapped route ${row.endpointUrl}`);
      checkWallet(row.payTo, 'mapped first-party row');
      if (row.network !== BASE || row.priceAtomic !== entry.amount) {
        throw new Error(`Mapped payment terms differ for ${row.endpointUrl}`);
      }
      return {
        ...row,
        description: entry.description,
        x402Version,
        hasLlmsTxt: hasLlmsTxt || row.hasLlmsTxt,
        operatorType: 'first_party' as const,
        claimed: true,
        sponsored: false,
        source: 'first_party' as const,
        sourceUrl: fullUrl,
      };
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    console.error(`[ingest] skipped first-party update for ${origin}; stored listings preserved: ${reason}`);
    report.stoppedReason = `first-party update skipped: ${reason}`;
    return null;
  }
}
