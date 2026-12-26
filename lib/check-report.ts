import type { ProbeResult } from '@/lib/x402-probe';

export type CheckDiscovery = {
  wellKnownX402: boolean;
  openapi: boolean;
  apiCatalog: boolean;
};

export type SavedCheckReport = {
  url: string;
  paid: false;
  probe: {
    success: boolean;
    status: string;
    message: string;
    x402Version: string | null;
    method: string | null;
    httpStatus: number | null;
    postOnly: boolean;
    failureClass: string | null;
  };
  options: NonNullable<ProbeResult['options']>;
  discovery: CheckDiscovery;
  notes: string[];
  diagnosis: string;
};

export const CHECK_HOURLY_LIMIT = 30;

export function checkRateDecision(recent: number, limit = CHECK_HOURLY_LIMIT): 'allow' | 'limit' {
  if (recent >= limit) return 'limit';
  return 'allow';
}

export function explainCheck(result: Pick<ProbeResult, 'failureClass' | 'postOnly' | 'message' | 'status'>): string {
  const failure = result.failureClass ?? null;
  switch (failure) {
    case 'deployment_disabled':
      return 'This HTTP 402 is Vercel’s DEPLOYMENT_DISABLED response, not an x402 payment requirement. The deployment is turned off.';
    case 'solana_only':
      return 'A complete Solana payment option verified. The public directory lists EVM and Kaspa mainnet terms, so a Solana-only endpoint is not added as a directory row from this check.';
    case 'incomplete_v1':
      return 'The HTTP 402 body is missing a complete x402 accepts entry. A v1 body needs an integer amount, asset, network, and payTo.';
    case 'no_402':
      return result.message;
    case 'private_url':
      return 'That URL points at a private or local address, so it was not fetched.';
    case 'unparsed_402':
      return 'HTTP 402 arrived, but neither a v1 JSON body nor a v2 PAYMENT-REQUIRED header contained payment terms.';
    case null:
      if (result.postOnly) {
        return `${result.message} GET did not return 402; the payment terms came from POST only.`;
      }
      return result.message;
    default: {
      const neverFailure: never = failure;
      return neverFailure;
    }
  }
}

export function checkReportFromProbe(url: string, probe: ProbeResult, discovery: CheckDiscovery): SavedCheckReport {
  return {
    url,
    paid: false,
    probe: {
      success: probe.success,
      status: probe.status,
      message: probe.message,
      x402Version: probe.x402Version ?? null,
      method: probe.methodUsed ?? null,
      httpStatus: probe.httpStatus ?? null,
      postOnly: probe.postOnly ?? false,
      failureClass: probe.failureClass ?? null,
    },
    options: probe.options ?? [],
    discovery,
    notes: checkNotes(probe),
    diagnosis: explainCheck(probe),
  };
}

export function readSavedCheckReport(value: unknown): SavedCheckReport | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<SavedCheckReport>;
  if (typeof record.diagnosis !== 'string' || !record.probe || typeof record.probe !== 'object') return null;
  return record as SavedCheckReport;
}

export function checkNotes(result: Pick<ProbeResult, 'failureClass' | 'postOnly' | 'message' | 'status'>): string[] {
  const note = explainCheck(result);
  if (!note || note === result.message) {
    return result.postOnly && !result.failureClass ? [explainCheck(result)] : [];
  }
  return [note];
}
