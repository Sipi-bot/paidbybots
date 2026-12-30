import { FAST_TRACK_PAY_TO } from '@/lib/fast-track';
import { OPERATOR_FAST_TRACK_PAY_TO, PREVIOUS_OPERATOR_PAY_TO } from '@/lib/revshare/constants';
import { exclusionSet } from '@/lib/revshare/window';
import { normalizeWallet } from '@/lib/revshare/wallets';

function splitEnvWallets(name: string): string[] {
  return (process.env[name] ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

export function operatorWallets(): string[] {
  return [
    FAST_TRACK_PAY_TO,
    OPERATOR_FAST_TRACK_PAY_TO,
    PREVIOUS_OPERATOR_PAY_TO,
    process.env.FEATURED_PAY_TO_ADDRESS ?? '',
    ...splitEnvWallets('REVSHARE_OPERATOR_WALLETS'),
    ...splitEnvWallets('REVSHARE_VERIFIER_WALLETS'),
    ...splitEnvWallets('REVSHARE_EXCLUDED_WALLETS'),
  ];
}

export function buildExclusionSet(input: {
  payTo: string;
  extra?: Array<string | null | undefined>;
}): Set<string> {
  return exclusionSet([input.payTo, ...operatorWallets(), ...(input.extra ?? [])]);
}

export function exclusionReasonFor(
  wallet: string,
  input: { payTo: string; disputed: Set<string> }
): string | null {
  const normalized = normalizeWallet(wallet);
  if (!normalized) return 'invalid';
  if (normalized === normalizeWallet(input.payTo)) return 'seller_own';
  if (input.disputed.has(normalized)) return 'disputed';
  if (exclusionSet(operatorWallets()).has(normalized)) return 'operator';
  return null;
}
