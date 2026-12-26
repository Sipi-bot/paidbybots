import { isKaspaAddress, isKaspaNetwork } from '@/lib/kaspa-address';

/** Official x402 CAIP-2 namespaces, including spec-only networks. Kaspa is not registered. */
const BAZAAR_NETWORK_NAMESPACES = new Set([
  'eip155',
  'solana',
  'tvm',
  'algorand',
  'stellar',
  'aptos',
  'hedera',
  'keeta',
  'near',
  'canton',
  'ccd',
  'xrpl',
  'cardano',
  'casper',
  'sui',
  'atto',
  'tron',
  'lnbtc',
  'starknet',
]);

export function assetDecimals(asset: string | null | undefined): number | null {
  const upper = (asset || '').trim().toUpperCase();
  if (!upper) return null;
  if (upper === 'USDC' || upper === 'USDT' || upper === 'USDC.BASE' || upper === 'USD COIN') return 6;
  if (upper === 'ETH' || upper === 'WETH') return 18;
  if (upper === 'KAS' || upper === 'TKAS') return 8;
  return null;
}

export function atomicToDecimal(atomicAmount: string, asset: string): string {
  const decimals = assetDecimals(asset);
  if (decimals === null || !/^\d+$/.test(atomicAmount)) return atomicAmount;
  const amount = BigInt(atomicAmount);
  const divisor = BigInt(10) ** BigInt(decimals);
  const whole = amount / divisor;
  const fraction = amount % divisor;
  if (fraction === BigInt(0)) return whole.toString();
  const fractionStr = fraction.toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${whole}.${fractionStr}`;
}

export function decimalToAtomic(price: string, asset: string): string | null {
  if (!/^\d+(\.\d+)?$/.test(price)) return null;
  const decimals = assetDecimals(asset);
  if (decimals === null) return null;
  const [whole, fraction = ''] = price.split('.');
  const fractionPadded = (fraction + '0'.repeat(decimals)).slice(0, decimals);
  return (BigInt(whole || '0') * (BigInt(10) ** BigInt(decimals)) + BigInt(fractionPadded || '0')).toString();
}

export function displayNetwork(network: string | null | undefined): string | null {
  const value = network?.trim();
  if (!value) return null;
  const lower = value.toLowerCase();
  if (lower === 'eip155:8453' || lower === 'base' || lower === 'base-mainnet') return 'Base';
  if (lower === 'kaspa:mainnet') return 'Kaspa mainnet';
  const kaspaTestnet = lower.match(/^kaspa:(testnet-[a-z0-9-]+)$/);
  if (kaspaTestnet) return `Kaspa ${kaspaTestnet[1]}`;
  return value;
}

export function explorerAddressUrl(network: string | null | undefined, payTo: string | null | undefined): string | null {
  const address = payTo?.trim();
  const net = network?.trim().toLowerCase();
  if (!address || !net) return null;
  if ((net === 'eip155:8453' || net === 'base' || net === 'base-mainnet') && /^0x[a-fA-F0-9]{40}$/.test(address)) {
    return `https://basescan.org/address/${address}`;
  }
  if (net === 'eip155:1' && /^0x[a-fA-F0-9]{40}$/.test(address)) {
    return `https://etherscan.io/address/${address}`;
  }
  if (net === 'kaspa:mainnet' && isKaspaAddress(address)) {
    return `https://explorer.kaspa.org/addresses/${address}`;
  }
  const kaspaTestnet = net.match(/^kaspa:testnet-(\d+)$/);
  if (kaspaTestnet && isKaspaAddress(address)) {
    return `https://explorer-tn${kaspaTestnet[1]}.kaspa.org/addresses/${address}`;
  }
  return null;
}

/**
 * Bazaar discovery uses the official x402 network list.
 * Kaspa CAIP-style ids are valid directory rows, but they are not Bazaar-payable.
 */
export function isBazaarPayableNetwork(network: string | null | undefined): boolean {
  const value = network?.trim().toLowerCase();
  if (!value) return true;
  if (value === 'base' || value === 'base-mainnet') return true;
  if (isKaspaNetwork(value) || value.startsWith('kaspa:')) return false;
  const namespace = value.includes(':') ? value.slice(0, value.indexOf(':')) : '';
  if (!namespace) return true;
  return BAZAAR_NETWORK_NAMESPACES.has(namespace);
}
