/**
 * PayTo guard for PaidByBots catalog listings.
 *
 * Maryan-approved brief: OpenBot/Shared/openbot-fleet/briefs/20270101-pbb-payto-guard.md.
 * A listing whose Base payTo address fails a safety check is held, never
 * deleted: verified402=false, checkStatus='held: <reason>', and the public
 * message is exactly 'Held: payment address failed a safety check.'
 * (public surface filters verified402=true via lib/listing-kind.ts
 * publicListingWhere, so held rows disappear from the catalog but stay in the
 * database for review and reversal).
 *
 * Checks mirror the read-only scan of 2027-01-01 (payto-hijack-scan-20270101,
 * see briefs/payto-hijack-result.md):
 *   - zero / burn address rejection (dead end: nobody can spend from them);
 *   - EIP-7702 delegation: on-chain code starting 0xef0100 delegates the
 *     account to code[6:]; only delegates on the verified wallet-implementation
 *     allowlist (config/payto-delegate-allowlist.json) are accepted. The scan
 *     found 23 distinct delegates across the catalog; the two entries in the
 *     allowlist are the ones verified as well-known wallet implementations
 *     (Coinbase Smart Wallet, MetaMask delegator). Everything else is an
 *     unidentified delegation => hold;
 *   - Agentic Finance Graph free /api/planted endpoint (no sign-up): a
 *     taken_over.now=true, a dead_end verdict or planted=true holds the listing.
 *
 * Exit codes mirror scan.py pre-listing semantics:
 *   0 no issue reported; 2 incomplete or unsupported (no hold);
 *   3 AFG risk (taken over / dead end / planted) => hold;
 *   4 unidentified delegation requiring review => hold.
 */
import holdlistJson from '../config/payto-holdlist.json';
import allowlistJson from '../config/payto-delegate-allowlist.json';

export const HOLD_MESSAGE = 'Held: payment address failed a safety check.';
export const HOLD_REASON_FORWARDS_FUNDS = 'payTo_forwards_funds';
export const HOLD_REASON_DEAD_END = 'payTo_dead_end';
export const HOLD_REASON_GUARD = 'payto_guard';

export type PayToHoldReason =
  | 'payTo_forwards_funds'
  | 'payTo_dead_end'
  | 'payto_guard';

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
export const BURN_ADDRESS = '0x000000000000000000000000000000000000dead';
/** EIP-7702 delegation marker: on-chain code starts with this 4-byte prefix. */
export const EIP7702_CODE_PREFIX = '0xef0100';
/** Full on-chain code string length: 0x + ef0100 + 40 hex chars. */
export const EIP7702_CODE_LENGTH = EIP7702_CODE_PREFIX.length + 40;

export const BASE_RPC_URL = 'https://mainnet.base.org';
export const AFG_PLANTED_URL = 'https://agenticfinancegraph.com/api/planted';

type HoldlistEntryJson = {
  payTo: string;
  reason: string;
  endpointUrls: string[];
  addedAt: string;
  evidence: string;
};

type DelegateAllowlistJson = {
  address: string;
  implementation: string;
  source: string;
};

export type PayToHoldlistEntry = {
  payTo: string;
  reason: PayToHoldReason;
  endpointUrls: string[];
  addedAt: string;
  evidence: string;
};

export type PayToDelegateEntry = DelegateAllowlistJson;

export const payToHoldlist: PayToHoldlistEntry[] = (
  holdlistJson.entries as HoldlistEntryJson[]
).map((entry) => ({ ...entry, reason: entry.reason as PayToHoldReason }));

export const delegateAllowlist: PayToDelegateEntry[] =
  allowlistJson.delegates as DelegateAllowlistJson[];

const HOLD_REASON_BY_PAYTO = new Map<string, PayToHoldReason>(
  payToHoldlist.map((entry) => [entry.payTo.toLowerCase(), entry.reason])
);

const ALLOWED_DELEGATES = new Set<string>(
  delegateAllowlist.map((entry) => entry.address.toLowerCase())
);

export function normalizePayTo(address: string | null | undefined): string | null {
  if (!address) return null;
  const value = address.trim().toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(value) ? value : null;
}

export function holdStatusFor(reason: PayToHoldReason): string {
  return `held: ${reason}`;
}

/** True when a checkStatus string marks a held row ('held: ...'). */
export function isHeldCheckStatus(status: string | null | undefined): boolean {
  return typeof status === 'string' && status.startsWith('held:');
}

/** Fields every hold path writes. Rows are kept; nothing is deleted. */
export function heldFields(reason: PayToHoldReason): {
  verified402: boolean;
  checkStatus: string;
  checkMessage: string;
} {
  return {
    verified402: false,
    checkStatus: holdStatusFor(reason),
    checkMessage: HOLD_MESSAGE,
  };
}

/** True when the payTo address is on the config/payto-holdlist.json holdlist. */
export function isHeldPayTo(address: string | null | undefined): boolean {
  const value = normalizePayTo(address);
  return value !== null && HOLD_REASON_BY_PAYTO.has(value);
}

/**
 * Hold reason for a payTo address from static knowledge alone: the holdlist
 * entry, or a zero/burn address. Returns null when static checks cannot
 * decide (EOA, allowed or unknown delegation, regular contract).
 */
export function holdReasonForPayTo(
  address: string | null | undefined
): PayToHoldReason | null {
  const value = normalizePayTo(address);
  if (!value) return null;
  const listed = HOLD_REASON_BY_PAYTO.get(value);
  if (listed) return listed;
  if (value === ZERO_ADDRESS || value === BURN_ADDRESS) return HOLD_REASON_DEAD_END;
  return null;
}

export function isAllowlistedDelegate(address: string | null | undefined): boolean {
  const value = normalizePayTo(address);
  return value !== null && ALLOWED_DELEGATES.has(value);
}

/** Extracts the EIP-7702 delegate address from on-chain code, else null. */
export function delegateFromCode(code: string): string | null {
  const value = code.trim().toLowerCase();
  if (!value.startsWith(EIP7702_CODE_PREFIX)) return null;
  if (value.length < EIP7702_CODE_LENGTH) return null;
  return `0x${value.slice(EIP7702_CODE_PREFIX.length)}`;
}

/** Shape of the AFG free /api/planted response we read. */
export type AfgPlantedResult = {
  ok?: boolean;
  planted?: boolean;
  taken_over?: { now?: boolean } | null;
  dead_end?: { kind?: string } | null;
};

export type PayToCheckDeps = {
  getCode: (address: string) => Promise<string>;
  afgPlanted?: (address: string) => Promise<AfgPlantedResult>;
};

export type PayToCheckVerdict = {
  action: 'safe' | 'hold' | 'incomplete';
  /** scan.py exit-code semantics: 0 safe, 2 incomplete, 3 AFG risk, 4 unidentified delegation. */
  exitCode: 0 | 2 | 3 | 4;
  holdReason?: PayToHoldReason;
  detail: string;
  delegate: string | null;
};

/**
 * Full payTo safety check used by the daily cron and the pre-listing path.
 * Static holdlist/zero/burn decisions never touch the network; delegation
 * and AFG checks do. Network or RPC failures are 'incomplete' (exit 2) and
 * never hold a listing by themselves.
 */
export async function checkBasePayTo(
  address: string | null | undefined,
  deps: PayToCheckDeps
): Promise<PayToCheckVerdict> {
  const value = normalizePayTo(address);
  if (!value) {
    return {
      action: 'incomplete',
      exitCode: 2,
      detail: 'missing or invalid payTo address',
      delegate: null,
    };
  }
  if (value === ZERO_ADDRESS || value === BURN_ADDRESS) {
    return {
      action: 'hold',
      exitCode: 3,
      holdReason: HOLD_REASON_DEAD_END,
      detail:
        value === ZERO_ADDRESS
          ? 'zero address: nobody holds a key for it'
          : 'burn address: funds cannot be recovered',
      delegate: null,
    };
  }
  const listed = holdReasonForPayTo(value);
  if (listed) {
    return {
      action: 'hold',
      exitCode: 3,
      holdReason: listed,
      detail: 'payTo address is on the payTo holdlist',
      delegate: null,
    };
  }

  let code: string;
  try {
    code = await deps.getCode(value);
  } catch (error) {
    return {
      action: 'incomplete',
      exitCode: 2,
      detail: `eth_getCode failed: ${error instanceof Error ? error.message : String(error)}`,
      delegate: null,
    };
  }

  const delegate = delegateFromCode(code);
  if (code !== '0x' && code !== '' && delegate === null) {
    // Regular contract payTo: not a delegation and not a dead end. Left for
    // manual review like the scanner did; it never holds a listing alone.
    return {
      action: 'incomplete',
      exitCode: 2,
      detail: 'payTo is a contract (not EIP-7702 delegated); manual review required',
      delegate: null,
    };
  }
  if (delegate !== null && !isAllowlistedDelegate(delegate)) {
    return {
      action: 'hold',
      exitCode: 4,
      holdReason: HOLD_REASON_GUARD,
      detail: `EIP-7702 delegation to unidentified delegate ${delegate}`,
      delegate,
    };
  }

  if (deps.afgPlanted) {
    let afg: AfgPlantedResult;
    try {
      afg = await deps.afgPlanted(value);
    } catch (error) {
      return {
        action: 'incomplete',
        exitCode: 2,
        detail: `AFG check failed: ${error instanceof Error ? error.message : String(error)}`,
        delegate,
      };
    }
    if (afg.taken_over?.now === true) {
      return {
        action: 'hold',
        exitCode: 3,
        holdReason: HOLD_REASON_GUARD,
        detail: 'AFG reports the wallet taken over',
        delegate,
      };
    }
    if (afg.dead_end) {
      return {
        action: 'hold',
        exitCode: 3,
        holdReason: HOLD_REASON_DEAD_END,
        detail: 'AFG reports a dead-end payee',
        delegate,
      };
    }
    if (afg.planted === true) {
      return {
        action: 'hold',
        exitCode: 3,
        holdReason: HOLD_REASON_GUARD,
        detail: 'AFG reports a planted payee copy',
        delegate,
      };
    }
  }

  return {
    action: 'safe',
    exitCode: 0,
    detail: 'no issue reported',
    delegate,
  };
}

export type PayToGuardListingDb = {
  findMany: (args: {
    where?: Record<string, unknown>;
    select?: Record<string, boolean>;
    distinct?: string[];
  }) => Promise<Array<{ id?: string; payTo: string | null; endpointUrl?: string; checkStatus?: string | null }>>;
  updateMany: (args: {
    where: Record<string, unknown>;
    data: Record<string, unknown>;
  }) => Promise<{ count: number }>;
};

/**
 * Deploy-time hold: pins every holdlist payTo onto matching live rows.
 * Idempotent — re-running rewrites the same held fields and logs the same ids.
 */
export async function applyPayToHoldlist(
  db: PayToGuardListingDb,
  log: (line: string) => void = console.log
): Promise<string[]> {
  const held: string[] = [];
  for (const entry of payToHoldlist) {
    const rows = await db.findMany({
      where: { payTo: entry.payTo },
      select: { id: true, endpointUrl: true },
    });
    await db.updateMany({ where: { payTo: entry.payTo }, data: heldFields(entry.reason) });
    for (const row of rows) {
      if (!row.id) continue;
      held.push(row.id);
      log(`payTo guard: held ${row.id} ${row.endpointUrl ?? ''} (payTo ${entry.payTo}, ${entry.reason})`.trimEnd());
    }
  }
  return held;
}

/** Default AFG free planted lookup. Throws on transport/HTTP failure. */
export async function fetchAfgPlanted(
  address: string,
  fetchImpl: typeof fetch = fetch
): Promise<AfgPlantedResult> {
  const response = await fetchImpl(`${AFG_PLANTED_URL}?address=${address}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`AFG HTTP ${response.status}`);
  const data = (await response.json()) as AfgPlantedResult;
  if (data.ok !== true) throw new Error('AFG response not ok');
  return data;
}

/** eth_getCode reader for one address against a public Base RPC. */
export function makeGetCode(
  fetchImpl: typeof fetch = fetch,
  rpcUrl: string = BASE_RPC_URL
): (address: string) => Promise<string> {
  return async (address: string): Promise<string> => {
    const response = await fetchImpl(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [address, 'latest'] }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`RPC HTTP ${response.status}`);
    const data = (await response.json()) as { result?: string; error?: { message?: string } };
    if (data.error) throw new Error(data.error.message ?? 'RPC error');
    return (data.result ?? '0x').toLowerCase();
  };
}

/** Batched eth_getCode (100 addresses per JSON-RPC request, as the scan did). */
export async function batchGetCodes(
  addresses: string[],
  fetchImpl: typeof fetch = fetch,
  rpcUrl: string = BASE_RPC_URL,
  batchSize = 100
): Promise<Map<string, string>> {
  const codes = new Map<string, string>();
  for (let start = 0; start < addresses.length; start += batchSize) {
    const batch = addresses.slice(start, start + batchSize);
    try {
      const response = await fetchImpl(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          batch.map((address, index) => ({
            jsonrpc: '2.0',
            id: index,
            method: 'eth_getCode',
            params: [address, 'latest'],
          }))
        ),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`RPC HTTP ${response.status}`);
      const data = (await response.json()) as Array<{ id: number; result?: string }>;
      for (const item of data) {
        const address = batch[item.id];
        if (address && typeof item.result === 'string') codes.set(address, item.result.toLowerCase());
      }
    } catch {
      // Leave this batch absent; those addresses resolve to 'incomplete' verdicts.
    }
  }
  return codes;
}

async function mapPool<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      await worker(items[current]);
    }
  });
  await Promise.all(workers);
}

export type PayToGuardReport = {
  /** Distinct Base payTo addresses evaluated with the full check. */
  checked: number;
  /** Listing ids held by this run (holdlist re-pin plus fresh holds). */
  held: string[];
  /** Addresses the guard could not decide on (exit 2). */
  errors: string[];
};

/**
 * Daily guard sweep. First re-pins the holdlist (so a recheck or ingest that
 * flipped a row cannot keep it published past this run), then scans every
 * distinct Base payTo that is not already held and holds dangerous ones.
 */
export async function runPayToGuard(
  db: { listing: PayToGuardListingDb },
  options: {
    fetchImpl?: typeof fetch;
    rpcUrl?: string;
    afgPlanted?: (address: string) => Promise<AfgPlantedResult>;
    getCode?: (address: string) => Promise<string>;
    concurrency?: number;
    log?: (line: string) => void;
  } = {}
): Promise<PayToGuardReport> {
  const log = options.log ?? console.log;
  const fetchImpl = options.fetchImpl ?? fetch;
  const held = await applyPayToHoldlist(db.listing, log);

  const rows = await db.listing.findMany({
    where: {
      network: 'eip155:8453',
      payTo: { not: null },
      OR: [{ checkStatus: null }, { checkStatus: { not: { startsWith: 'held:' } } }],
    },
    distinct: ['payTo'],
    select: { payTo: true },
  });
  const addresses = [...new Set(rows.map((row) => (row.payTo ?? '').toLowerCase()).filter(Boolean))];

  const codes = options.getCode
    ? null
    : await batchGetCodes(addresses, fetchImpl, options.rpcUrl ?? BASE_RPC_URL);
  const getCode =
    options.getCode ??
    (async (address: string): Promise<string> => {
      const code = codes?.get(address);
      if (code === undefined) throw new Error('eth_getCode unavailable');
      return code;
    });
  const afgPlanted = options.afgPlanted ?? ((address: string) => fetchAfgPlanted(address, fetchImpl));

  const errors: string[] = [];
  await mapPool(addresses, options.concurrency ?? 8, async (address) => {
    try {
      const verdict = await checkBasePayTo(address, { getCode, afgPlanted });
      if (verdict.action === 'hold') {
        const rows = await db.listing.findMany({ where: { payTo: address }, select: { id: true } });
        await db.listing.updateMany({
          where: { payTo: address },
          data: heldFields(verdict.holdReason ?? HOLD_REASON_GUARD),
        });
        for (const row of rows) {
          if (!row.id) continue;
          held.push(row.id);
          log(`payTo guard: held ${row.id} (payTo ${address}, ${verdict.holdReason ?? HOLD_REASON_GUARD}: ${verdict.detail})`);
        }
      } else if (verdict.action === 'incomplete') {
        errors.push(`${address}: ${verdict.detail}`);
      }
    } catch (error) {
      errors.push(`${address}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  return { checked: addresses.length, held, errors };
}
