import axios, { AxiosError, type AxiosRequestConfig, type AxiosResponse } from 'axios';
import { healthBudget } from '@/lib/probe-budget';
import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { resolveProbeRedirect, resolvePublicProbeUrl } from '@/lib/health-ssrf';

export class ProbeBlockedError extends Error {
  constructor(message = 'URL or redirect targets private or local network (not allowed)') {
    super(message);
    this.name = 'ProbeBlockedError';
  }
}

export class ProbeBudgetError extends Error {
  constructor() {
    super('Probe request limit reached for this MCP request. Send fewer probe requests.');
    this.name = 'ProbeBudgetError';
  }
}

const budgetStore = healthBudget;

export function withProbeBudget<T>(limit: number, run: () => Promise<T>): Promise<T> {
  return budgetStore.run({ used: 0, limit }, run);
}

export function consumeProbeBudget(): void {
  const budget = budgetStore.getStore();
  if (!budget) return;
  if (budget.used >= budget.limit) throw new ProbeBudgetError();
  budget.used += 1;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function locationOf(headers: unknown): string | null {
  if (!headers || typeof headers !== 'object') return null;
  const record = headers as Record<string, unknown>;
  const value = record.location ?? record.Location;
  return typeof value === 'string' && value ? value : null;
}

function pinnedLookup(records: Array<{ address: string; family: number }>): LookupFunction {
  return ((_hostname: string, options: unknown, callback: unknown) => {
    const cb = (typeof options === 'function' ? options : callback) as (
      err: Error | null,
      address: string | Array<{ address: string; family: number }>,
      family?: number
    ) => void;
    const all = Boolean(options && typeof options === 'object' && (options as { all?: boolean }).all);
    if (all) cb(null, records);
    else cb(null, records[0].address, records[0].family);
  }) as LookupFunction;
}

function pinnedAgent(protocol: string, records: Array<{ address: string; family: number }>) {
  const agent = protocol === 'https:' ? new https.Agent({ keepAlive: false }) : new http.Agent({ keepAlive: false });
  const lookup = pinnedLookup(records);
  const original = agent.createConnection;
  agent.createConnection = function (options, callback) {
    return original.call(this, { ...options, lookup }, callback);
  };
  return agent;
}

function withoutHopHeaders(headers: AxiosRequestConfig['headers'], dropBodyHeaders: boolean, crossOrigin: boolean) {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries((headers ?? {}) as Record<string, unknown>)) {
    const lower = key.toLowerCase();
    if (dropBodyHeaders && (lower === 'content-type' || lower === 'content-length')) continue;
    if (crossOrigin && (lower === 'mcp-session-id' || lower === 'authorization' || lower === 'cookie')) continue;
    if (typeof value === 'string') next[key] = value;
  }
  return next;
}

/**
 * Unpaid probe request. Every hop, including the first, is resolved and checked
 * before connecting, and the connection uses only the addresses that were checked.
 */
export async function safeProbeRequest(
  config: AxiosRequestConfig & { url: string }
): Promise<AxiosResponse> {
  const maxRedirects = typeof config.maxRedirects === 'number' ? config.maxRedirects : 5;
  let current = config.url;
  let method = (config.method ?? 'GET').toUpperCase();
  let data = config.data;
  let headers = config.headers;
  const timeout = typeof config.timeout === 'number' && config.timeout > 0 ? config.timeout : 10_000;
  const deadline = Date.now() + timeout;

  for (let hop = 0; ; hop += 1) {
    consumeProbeBudget();
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new AxiosError('timeout exceeded', AxiosError.ECONNABORTED);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let resolved: Awaited<ReturnType<typeof resolvePublicProbeUrl>>;
    try {
      resolved = await Promise.race([
        resolvePublicProbeUrl(current),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new AxiosError('timeout exceeded', AxiosError.ECONNABORTED)), remaining);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!resolved.ok) {
      if (resolved.unresolved) throw new AxiosError('Could not connect to endpoint', 'ENOTFOUND');
      throw new ProbeBlockedError();
    }

    const agent = pinnedAgent(resolved.url.protocol, resolved.records);
    let response: AxiosResponse;
    try {
      response = await axios({
        ...config,
        method,
        url: resolved.url.toString(),
        data,
        headers,
        timeout: Math.max(1, deadline - Date.now()),
        maxRedirects: 0,
        proxy: false,
        httpAgent: agent,
        httpsAgent: agent,
        validateStatus: (status) =>
          (maxRedirects > 0 && REDIRECT_STATUSES.has(status)) ||
          (config.validateStatus ? config.validateStatus(status) : status >= 200 && status < 300),
      });
    } finally {
      agent.destroy();
    }

    const location = locationOf(response.headers);
    if (!REDIRECT_STATUSES.has(response.status) || !location || maxRedirects === 0) {
      if (config.validateStatus && !config.validateStatus(response.status)) {
        throw new AxiosError('Request failed with status code ' + response.status, 'ERR_BAD_REQUEST', undefined, undefined, response);
      }
      return response;
    }
    if (hop >= maxRedirects) throw new Error('Too many redirects');

    const next = resolveProbeRedirect(resolved.url, location);
    if (!next) throw new Error('Redirect location is invalid');

    const nextUrl = new URL(next);
    const crossOrigin = nextUrl.origin !== resolved.url.origin;
    const switchToGet =
      (response.status === 303 && method !== 'HEAD') ||
      ((response.status === 301 || response.status === 302) && method === 'POST');
    if (switchToGet) method = 'GET';
    if (switchToGet) data = undefined;
    headers = withoutHopHeaders(headers, switchToGet, crossOrigin);
    current = next;
  }
}

