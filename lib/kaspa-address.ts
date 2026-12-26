/**
 * Kaspa address validation from rusty-kaspa:
 * prefix (`kaspa` / `kaspatest`) + cashaddr-style bech32 payload + 8-character checksum.
 * Addresses are lowercase. Version 0/8 carry 32 payload bytes; version 1 carries 33.
 */

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

const PREFIX_PAYLOAD_LEN: Record<number, number> = {
  0: 32,
  1: 33,
  8: 32,
};

export type KaspaAddressPrefix = 'kaspa' | 'kaspatest';

function charsetIndex(char: string): number {
  return CHARSET.indexOf(char);
}

function polymod(values: number[]): bigint {
  let checksum = BigInt(1);
  for (const value of values) {
    const high = checksum >> BigInt(35);
    checksum = ((checksum & BigInt('0x07ffffffff')) << BigInt(5)) ^ BigInt(value);
    if (high & BigInt(0x01)) checksum ^= BigInt('0x98f2bc8e61');
    if (high & BigInt(0x02)) checksum ^= BigInt('0x79b76d99e2');
    if (high & BigInt(0x04)) checksum ^= BigInt('0xf33e5fb3c4');
    if (high & BigInt(0x08)) checksum ^= BigInt('0xae2eabe2a8');
    if (high & BigInt(0x10)) checksum ^= BigInt('0x1e4f43e470');
  }
  return checksum ^ BigInt(1);
}

function prefixWords(prefix: string): number[] {
  return [...prefix].map((char) => char.charCodeAt(0) & 0x1f);
}

function convert5to8(words: number[]): number[] | null {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const word of words) {
    if (word < 0 || word > 31) return null;
    buffer = (buffer << 5) | word;
    bits += 5;
    while (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }
  return bytes;
}

function decodePayload(prefix: KaspaAddressPrefix, payload: string): boolean {
  if (payload.length <= 8) return false;
  const words: number[] = [];
  for (const char of payload) {
    const index = charsetIndex(char);
    if (index < 0) return false;
    words.push(index);
  }
  const data = words.slice(0, -8);
  const checksumWords = words.slice(-8);
  const expected = polymod([...prefixWords(prefix), 0, ...data, 0, 0, 0, 0, 0, 0, 0, 0]);
  const checksumBytes = convert5to8(checksumWords);
  if (!checksumBytes || checksumBytes.length !== 5) return false;
  let actual = BigInt(0);
  for (const byte of checksumBytes) actual = (actual << BigInt(8)) | BigInt(byte);
  if (expected !== actual) return false;
  const decoded = convert5to8(data);
  if (!decoded || decoded.length < 2) return false;
  const version = decoded[0];
  const body = decoded.slice(1);
  return PREFIX_PAYLOAD_LEN[version] === body.length;
}

export function parseKaspaAddress(value: string): { prefix: KaspaAddressPrefix; address: string } | null {
  const address = value.trim();
  if (address !== address.toLowerCase()) return null;
  const split = address.indexOf(':');
  if (split <= 0 || split !== address.lastIndexOf(':')) return null;
  const prefix = address.slice(0, split);
  if (prefix !== 'kaspa' && prefix !== 'kaspatest') return null;
  const payload = address.slice(split + 1);
  if (!decodePayload(prefix, payload)) return null;
  return { prefix, address };
}

export function isKaspaAddress(value: string): boolean {
  return parseKaspaAddress(value) !== null;
}

/** CAIP-style Kaspa networks used by the Kaspa x402 binding. */
export function isKaspaNetwork(network: string): boolean {
  const value = network.trim().toLowerCase();
  return value === 'kaspa:mainnet' || /^kaspa:testnet-[a-z0-9-]+$/.test(value);
}

export function kaspaAddressMatchesNetwork(payTo: string, network: string): boolean {
  const parsed = parseKaspaAddress(payTo);
  if (!parsed || !isKaspaNetwork(network)) return false;
  const value = network.trim().toLowerCase();
  if (value === 'kaspa:mainnet') return parsed.prefix === 'kaspa';
  return parsed.prefix === 'kaspatest';
}
