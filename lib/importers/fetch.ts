import { IMPORT_USER_AGENT, provenanceIsForbidden, urlIsForbiddenSource } from '@/lib/importers/policy';
import {
  map402IndexService,
  mapMcpServer,
  mapNohumansListing,
  mapOpenApiDocument,
  mapWellKnownX402,
  mapX402ListService,
  unwrapX402ListDetail,
} from '@/lib/importers/map';
import { emptyReport, type ImportReport, type ImportRow, type RequestBudget } from '@/lib/importers/types';
import { loadFirstPartyManifest } from '@/lib/importers/first-party-manifest';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type SaveRow = (row: ImportRow) => Promise<'created' | 'updated' | 'skipped'>;

type Fetched = { ok: true; text: string; status: number } | { ok: false; status: number; message: string; stop: boolean };

async function fetchText(url: string, fetchImpl: FetchLike): Promise<Fetched> {
  if (urlIsForbiddenSource(url)) {
    return { ok: false, status: 0, message: 'Refusing forbidden or unsafe URL', stop: false };
  }
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': IMPORT_USER_AGENT,
        Accept: 'application/json, application/x-ndjson, text/plain',
      },
    });
  } catch (error) {
    return {
      ok: false,
      status: 0,
      message: error instanceof Error ? error.message : 'Fetch failed',
      stop: false,
    };
  }
  if (response.status === 429) {
    return { ok: false, status: 429, message: 'Rate limited', stop: true };
  }
  if (response.status >= 300 && response.status < 400) {
    return { ok: false, status: response.status, message: 'Redirects are not followed', stop: false };
  }
  if (!response.ok) {
    return { ok: false, status: response.status, message: `HTTP ${response.status}`, stop: false };
  }
  const text = await response.text();
  if (text.length > 5_000_000) {
    return { ok: false, status: response.status, message: 'Response too large', stop: true };
  }
  return { ok: true, text, status: response.status };
}

function tally(report: ImportReport, outcome: 'created' | 'updated' | 'skipped') {
  if (outcome === 'created') report.created += 1;
  else if (outcome === 'updated') report.updated += 1;
  else report.skipped += 1;
}

async function saveRows(report: ImportReport, rows: ImportRow[], save: SaveRow) {
  const concurrency = 8;
  for (let start = 0; start < rows.length; start += concurrency) {
    const outcomes = await Promise.all(rows.slice(start, start + concurrency).map((row) => save(row)));
    for (const outcome of outcomes) tally(report, outcome);
  }
}

export async function importX402List(options: {
  fetchImpl: FetchLike;
  budget: RequestBudget;
  save: SaveRow;
  maxPages?: number;
}): Promise<ImportReport> {
  const report = emptyReport();
  const maxPages = options.maxPages ?? 5;
  for (let page = 1; page <= maxPages; page += 1) {
    if (!(await options.budget.take())) {
      report.stoppedReason = 'request budget exhausted';
      break;
    }
    report.requests += 1;
    const listUrl = `https://x402-list.com/api/v1/services?per_page=100&page=${page}&source=all`;
    const list = await fetchText(listUrl, options.fetchImpl);
    if (!list.ok) {
      report.stoppedReason = list.message;
      if (list.stop) break;
      break;
    }
    const parsed = JSON.parse(list.text) as { data?: unknown[] };
    const services = Array.isArray(parsed.data) ? parsed.data : [];
    if (services.length === 0) break;

    for (const service of services) {
      if (!service || typeof service !== 'object') continue;
      const record = service as Record<string, unknown>;
      if (provenanceIsForbidden(record.source)) {
        report.skippedForbidden += 1;
        continue;
      }
      const slug = typeof record.slug === 'string' ? record.slug : '';
      let detail: Record<string, unknown> | null = null;
      if (slug && (await options.budget.take())) {
        report.requests += 1;
        const detailUrl = `https://x402-list.com/api/v1/services/${encodeURIComponent(slug)}`;
        const detailResponse = await fetchText(detailUrl, options.fetchImpl);
        if (!detailResponse.ok) {
          if (detailResponse.stop) {
            report.stoppedReason = detailResponse.message;
            return report;
          }
        } else {
          detail = unwrapX402ListDetail(JSON.parse(detailResponse.text) as unknown);
          if (provenanceIsForbidden(detail?.source)) {
            report.skippedForbidden += 1;
            continue;
          }
        }
      }
      for (const row of mapX402ListService(record, detail)) {
        tally(report, await options.save(row));
      }
    }
    if (services.length < 100) break;
  }
  return report;
}

export function rowsFromNohumansText(text: string, maxRows: number): { rows: ImportRow[]; skippedForbidden: number } {
  const rows: ImportRow[] = [];
  let skippedForbidden = 0;
  const trimmed = text.trim();
  if (!trimmed) return { rows, skippedForbidden };
  let records: unknown[] = [];
  const ndjson = () =>
    trimmed.split(/\n/).flatMap((line) => {
      const item = line.trim();
      if (!item) return [];
      try {
        return [JSON.parse(item) as unknown];
      } catch {
        return [];
      }
    });
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) records = parsed;
      else if (parsed && typeof parsed === 'object') {
        const object = parsed as { results?: unknown[]; data?: unknown[] };
        records = object.results ?? object.data ?? [parsed];
      }
    } catch {
      records = ndjson();
    }
  } else {
    records = ndjson();
  }
  for (const record of records) {
    if (rows.length >= maxRows) break;
    if (!record || typeof record !== 'object') continue;
    const raw = record as Record<string, unknown>;
    if (provenanceIsForbidden(raw.source)) {
      skippedForbidden += 1;
      continue;
    }
    const row = mapNohumansListing(raw);
    if (row) rows.push(row);
  }
  return { rows, skippedForbidden };
}

export async function importNohumans(options: {
  fetchImpl: FetchLike;
  budget: RequestBudget;
  save: SaveRow;
  maxRows: number;
}): Promise<ImportReport> {
  const report = emptyReport();
  if (!(await options.budget.take())) {
    report.stoppedReason = 'request budget exhausted';
    return report;
  }
  report.requests += 1;
  const response = await fetchText('https://api.nohumans.directory/v1/export', options.fetchImpl);
  if (!response.ok) {
    report.stoppedReason = response.message;
    return report;
  }
  const parsed = rowsFromNohumansText(response.text, options.maxRows);
  report.skippedForbidden += parsed.skippedForbidden;
  for (const row of parsed.rows) {
    tally(report, await options.save(row));
  }
  return report;
}

export async function importMcpRegistry(options: {
  fetchImpl: FetchLike;
  budget: RequestBudget;
  save: SaveRow;
  maxPages?: number;
}): Promise<ImportReport> {
  const report = emptyReport();
  const maxPages = options.maxPages ?? 2;
  let cursor = '';
  for (let page = 0; page < maxPages; page += 1) {
    if (!(await options.budget.take())) {
      report.stoppedReason = 'request budget exhausted';
      break;
    }
    report.requests += 1;
    const url = new URL('https://registry.modelcontextprotocol.io/v0/servers');
    url.searchParams.set('limit', '30');
    url.searchParams.set('version', 'latest');
    if (cursor) url.searchParams.set('cursor', cursor);
    const response = await fetchText(url.toString(), options.fetchImpl);
    if (!response.ok) {
      report.stoppedReason = response.message;
      break;
    }
    const parsed = JSON.parse(response.text) as {
      servers?: unknown[];
      metadata?: { nextCursor?: string };
    };
    const servers = Array.isArray(parsed.servers) ? parsed.servers : [];
    for (const server of servers) {
      if (!server || typeof server !== 'object') continue;
      for (const row of mapMcpServer(server as Record<string, unknown>)) {
        tally(report, await options.save(row));
      }
    }
    const next = parsed.metadata?.nextCursor;
    if (!next) break;
    cursor = next;
  }
  return report;
}

export async function importOriginFiles(options: {
  // A string is an origin to scan at the standard paths. A string array is
  // one origin with exact discovery files, used when the live files are known
  // and probing every standard path would waste the hourly request budget.
  origins: Array<string | string[]>;
  fetchImpl: FetchLike;
  budget: RequestBudget;
  save: SaveRow;
  firstPartyOrigins?: string[];
}): Promise<ImportReport> {
  const report = emptyReport();
  for (const originEntry of options.origins) {
    const originInputs = Array.isArray(originEntry) ? originEntry : [originEntry];
    let origin: string;
    try {
      origin = new URL(originInputs[0]).origin;
      if (originInputs.some((input) => new URL(input).origin !== origin)) {
        report.skipped += 1;
        continue;
      }
    } catch {
      report.skipped += 1;
      continue;
    }
    if (urlIsForbiddenSource(origin + '/')) {
      report.skippedForbidden += 1;
      continue;
    }
    const firstParty = (options.firstPartyOrigins ?? []).some((o) => { try { return new URL(o).origin === origin; } catch { return false; } });
    // llms.txt is an origin-level discovery document. One budgeted fetch per
    // origin; the flag is applied to rows mapped from that origin below.
    // fetchText already refuses forbidden URLs, does not follow redirects,
    // and caps response size.
    if (!(await options.budget.take())) {
      report.stoppedReason = 'request budget exhausted';
      if (firstParty) console.error(`[ingest] skipped first-party update for ${origin}; stored listings preserved: request budget exhausted`);
      return report;
    }
    report.requests += 1;
    const llms = await fetchText(`${origin}/llms.txt`, options.fetchImpl);
    if (!llms.ok && llms.status === 429) {
      report.stoppedReason = llms.message;
      if (firstParty) console.error(`[ingest] skipped first-party update for ${origin}; stored listings preserved: rate limited`);
      return report;
    }
    const hasLlmsTxt = llms.ok && llms.text.trim().length > 0;
    if (firstParty) {
      const rows = await loadFirstPartyManifest({
        origin,
        fetchImpl: options.fetchImpl,
        budget: options.budget,
        report,
        hasLlmsTxt,
      });
      if (rows) await saveRows(report, rows, options.save);
      continue;
    }
    const exactTargets = (Array.isArray(originEntry) ? originInputs : [])
      .map((input) => new URL(input))
      .filter((url) => url.pathname !== '/')
      .map((url) => ({
        path: `${url.pathname}${url.search}`,
        kind: url.pathname.endsWith('/openapi.json') ? 'openapi' as const : 'well-known' as const,
      }));
    const targets = firstParty
      ? [{ path: '/.well-known/x402', kind: 'well-known' as const }]
      : exactTargets.length > 0
        ? exactTargets
        : [
            { path: '/openapi.json', kind: 'openapi' as const },
            { path: '/.well-known/x402', kind: 'well-known' as const },
            { path: '/.well-known/x402.json', kind: 'well-known' as const },
          ];
    for (const target of targets) {
      if (!(await options.budget.take())) {
        report.stoppedReason = 'request budget exhausted';
        return report;
      }
      report.requests += 1;
      const pageUrl = `${origin}${target.path}`;
      const response = await fetchText(pageUrl, options.fetchImpl);
      if (!response.ok) {
        if (response.stop) {
          report.stoppedReason = response.message;
          return report;
        }
        continue;
      }
      let body: unknown;
      try {
        body = JSON.parse(response.text);
      } catch {
        continue;
      }
      const rows = target.kind === 'openapi' ? mapOpenApiDocument(body, pageUrl) : mapWellKnownX402(body, pageUrl);
      const isFirstParty = (options.firstPartyOrigins ?? []).some((o) => { try { return new URL(o).origin === origin; } catch { return false; } });
      const prepared = rows.map((row) => {
        const withLlms = hasLlmsTxt ? { ...row, hasLlmsTxt: true } : row;
        return isFirstParty
          ? { ...withLlms, operatorType: 'first_party' as const, claimed: true, sponsored: false, source: 'first_party' as const, sourceUrl: pageUrl }
          : withLlms;
      });
      await saveRows(report, prepared, options.save);
    }
  }
  return report;
}

/** One page of the free 402 Index API. Bazaar-provenance rows are skipped by policy. */
export async function import402IndexPage(options: {
  fetchImpl: FetchLike;
  budget: RequestBudget;
  save: SaveRow;
  offset: number;
  limit?: number;
}): Promise<ImportReport> {
  const report = emptyReport();
  if (!(await options.budget.take())) { report.stoppedReason = 'request budget exhausted'; return report; }
  report.requests += 1;
  const limit = Math.min(options.limit ?? 200, 200);
  const url = `https://402index.io/api/v1/services?protocol=x402&verified=true&limit=${limit}&offset=${Math.max(0, options.offset)}`;
  const response = await fetchText(url, options.fetchImpl);
  if (!response.ok) { report.stoppedReason = response.message; return report; }
  let parsed: { services?: unknown[]; data?: unknown[]; results?: unknown[] };
  try { parsed = JSON.parse(response.text); } catch { report.stoppedReason = 'invalid JSON'; return report; }
  const services = parsed.services ?? parsed.data ?? parsed.results ?? [];
  const rows: ImportRow[] = [];
  for (const service of services) {
    if (!service || typeof service !== 'object') continue;
    const record = service as Record<string, unknown>;
    if (provenanceIsForbidden(record.source)) { report.skippedForbidden += 1; continue; }
    const row = map402IndexService(record);
    if (!row) { report.skipped += 1; continue; }
    rows.push(row);
  }
  await saveRows(report, rows, options.save);
  return report;
}
