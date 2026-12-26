const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;

export function normalizeWallet(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  if (!EVM_ADDRESS.test(trimmed)) return null;
  return trimmed;
}

export function walletsEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeWallet(a);
  const right = normalizeWallet(b);
  return Boolean(left && right && left === right);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readAddress(value: unknown): string | null {
  return typeof value === 'string' ? normalizeWallet(value) : null;
}

function payerFromRecord(record: Record<string, unknown> | null): string | null {
  if (!record) return null;
  const authorization = asRecord(record.authorization);
  return (
    readAddress(authorization?.from) ||
    readAddress(record.from) ||
    readAddress(record.payer) ||
    readAddress(record.account) ||
    null
  );
}

export function decodePaymentHeader(header: string): unknown | null {
  const trimmed = header.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // Header is usually base64 JSON.
  }
  try {
    const parsed = JSON.parse(Buffer.from(trimmed, 'base64').toString('utf8')) as unknown;
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    return null;
  }
  return null;
}

/**
 * Reads the buyer wallet from an x402 payment header.
 * Does not verify the signature. The seller or facilitator still settles.
 */
export function payerFromPaymentHeader(header: string | null | undefined): string | null {
  if (!header) return null;
  const decoded = decodePaymentHeader(header);
  const root = asRecord(decoded);
  if (!root) return null;
  const payload = asRecord(root.payload);
  const nested = asRecord(payload?.payload);
  return (
    payerFromRecord(payload) ||
    payerFromRecord(nested) ||
    payerFromRecord(root) ||
    readAddress(root.payer) ||
    null
  );
}

export function paymentHeaderFrom(headers: { get(name: string): string | null }): string | null {
  return headers.get('payment-signature') || headers.get('x-payment');
}

export function atomicToUsd(atomic: bigint, decimals = 6): string {
  const zero = BigInt(0);
  const negative = atomic < zero;
  const value = negative ? -atomic : atomic;
  const base = BigInt(10) ** BigInt(decimals);
  const whole = value / base;
  const fraction = (value % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  const text = fraction ? `${whole.toString()}.${fraction}` : whole.toString();
  return negative ? `-${text}` : text;
}

export function usdToAtomic(usd: string, decimals = 6): bigint {
  const trimmed = usd.trim();
  if (!trimmed) return BigInt(0);
  const negative = trimmed.startsWith('-');
  const raw = negative ? trimmed.slice(1) : trimmed;
  const [wholePart, fractionPart = ''] = raw.split('.');
  const whole = BigInt(wholePart || '0');
  const fraction = (fractionPart + '0'.repeat(decimals)).slice(0, decimals);
  const atomic = whole * BigInt(10) ** BigInt(decimals) + BigInt(fraction || '0');
  return negative ? -atomic : atomic;
}

export function shareAtomic(grossAtomic: bigint, rate: string): bigint {
  const rateAtomic = usdToAtomic(rate, 4);
  return (grossAtomic * rateAtomic) / BigInt(10_000);
}
