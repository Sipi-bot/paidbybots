import { isKaspaAddress, isKaspaNetwork, kaspaAddressMatchesNetwork, parseKaspaAddress } from '@/lib/kaspa-address';
import {
  atomicToDecimal,
  displayNetwork,
  explorerAddressUrl,
  isBazaarPayableNetwork,
} from '@/lib/payment-display';

const KASGATE_PAY_TO = 'kaspa:pzef8e0msgwqg9ez225j3mrk33zwvmqs2gndugwhqwmk9p465je8ggjzpj9u5';
const KASGATE_FEE_TO = 'kaspa:qypmlhndw5zfe4g2zt4wzfpumn3h6shcf0g6fhjcajnl78s4f7jwczsejhn4fjr';

describe('Kaspa address validation', () => {
  it('accepts rusty-kaspa vectors and the KasGate payTo', () => {
    expect(isKaspaAddress('kaspa:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqkx9awp4e')).toBe(true);
    expect(isKaspaAddress('kaspa:qp0l70zd5x85ttwd6jv7g3s3a8llzj96d8dncn4zmhv4tlzx5k2jyqh70xmfj')).toBe(true);
    expect(isKaspaAddress('kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqhqrxplya')).toBe(true);
    expect(isKaspaAddress('kaspatest:qyqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqhe837j2d')).toBe(true);
    expect(parseKaspaAddress(KASGATE_PAY_TO)).toEqual({ prefix: 'kaspa', address: KASGATE_PAY_TO });
    expect(isKaspaAddress(KASGATE_FEE_TO)).toBe(true);
  });

  it('rejects bad checksums, mixed case, and the wrong prefix for the network', () => {
    expect(isKaspaAddress('kaspa:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqkx9awp4l')).toBe(false);
    expect(isKaspaAddress('kaspa:notanaddress')).toBe(false);
    expect(isKaspaAddress('KASPA:pzef8e0msgwqg9ez225j3mrk33zwvmqs2gndugwhqwmk9p465je8ggjzpj9u5')).toBe(false);
    expect(kaspaAddressMatchesNetwork(KASGATE_PAY_TO, 'kaspa:mainnet')).toBe(true);
    expect(kaspaAddressMatchesNetwork(KASGATE_PAY_TO, 'kaspa:testnet-10')).toBe(false);
    expect(kaspaAddressMatchesNetwork('kaspatest:qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqhqrxplya', 'kaspa:testnet-10')).toBe(true);
    expect(isKaspaNetwork('kaspa:mainnet')).toBe(true);
    expect(isKaspaNetwork('kaspa:testnet-11')).toBe(true);
    expect(isKaspaNetwork('mainnet')).toBe(false);
  });
});

describe('payment display for non-USDC assets', () => {
  it('formats KAS with 8 decimals and leaves unknown assets atomic', () => {
    expect(atomicToDecimal('60000000', 'KAS')).toBe('0.6');
    expect(atomicToDecimal('1000', 'USDC')).toBe('0.001');
    expect(atomicToDecimal('42', 'XYZ')).toBe('42');
  });

  it('labels Kaspa networks and only links explorers it knows', () => {
    expect(displayNetwork('kaspa:mainnet')).toBe('Kaspa mainnet');
    expect(displayNetwork('kaspa:testnet-10')).toBe('Kaspa testnet-10');
    expect(displayNetwork('eip155:8453')).toBe('Base');
    expect(displayNetwork('eip155:137')).toBe('eip155:137');
    expect(explorerAddressUrl('kaspa:mainnet', KASGATE_PAY_TO)).toBe(
      `https://explorer.kaspa.org/addresses/${KASGATE_PAY_TO}`
    );
    expect(explorerAddressUrl('eip155:8453', '0x1111111111111111111111111111111111111111')).toContain('basescan.org');
    expect(explorerAddressUrl('eip155:137', '0x1111111111111111111111111111111111111111')).toBeNull();
  });

  it('does not treat Kaspa as a Bazaar-payable network', () => {
    expect(isBazaarPayableNetwork('eip155:8453')).toBe(true);
    expect(isBazaarPayableNetwork('solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp')).toBe(true);
    expect(isBazaarPayableNetwork('kaspa:mainnet')).toBe(false);
    expect(isBazaarPayableNetwork('kaspa:testnet-10')).toBe(false);
  });
});
