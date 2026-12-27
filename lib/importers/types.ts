export type ImportSource =
  | 'x402_list'
  | 'nohumans'
  | 'mcp_registry'
  | 'origin_file'
  | 'first_party'
  | 'open402'
  | 'allagents'
  | 'pay_skills'
  | '402_index'
  | 'trust_index';

export interface ImportRow {
  endpointUrl: string;
  method: string;
  name: string | null;
  description: string | null;
  category: string | null;
  priceUsd: string | null;
  priceAtomic: string | null;
  asset: string | null;
  network: string | null;
  payTo: string | null;
  scheme: string | null;
  x402Version?: string | null;
  checkStatus?: string | null;
  checkMessage?: string | null;
  source: ImportSource;
  sourceLicense: string;
  sourceUrl: string;
  operatorType: 'first_party' | 'third_party';
  claimed: boolean;
  sponsored: boolean;
  verified402: boolean;
  hasOpenapi: boolean;
  hasWellKnownX402: boolean;
  hasLlmsTxt: boolean;
}

export interface ImportReport {
  created: number;
  updated: number;
  skipped: number;
  skippedForbidden: number;
  requests: number;
  stoppedReason: string | null;
}

export function emptyReport(): ImportReport {
  return {
    created: 0,
    updated: 0,
    skipped: 0,
    skippedForbidden: 0,
    requests: 0,
    stoppedReason: null,
  };
}

export class RequestBudget {
  used = 0;

  constructor(
    readonly maxRequests: number,
    readonly delayMs: number,
    private readonly sleepFn: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms))
  ) {}

  async take(): Promise<boolean> {
    if (this.used >= this.maxRequests) return false;
    if (this.used > 0 && this.delayMs > 0) {
      await this.sleepFn(this.delayMs);
    }
    this.used += 1;
    return true;
  }
}

export function cappedMax(requested: number, hardCap: number): number {
  if (!Number.isFinite(requested) || requested < 1) return 1;
  return Math.min(Math.floor(requested), hardCap);
}
