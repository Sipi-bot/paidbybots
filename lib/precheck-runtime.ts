/**
 * Runtime access to the issuer signing seed. The seed never leaves the server;
 * only the derived public JWKS is published.
 */
export const PRECHECK_ISSUER_SEED_ENV = 'PRECHECK_ISSUER_SEED';

/** 64 lowercase hex chars (32 bytes) or null when not configured. */
export function issuerSeed(): string | null {
  const raw = process.env[PRECHECK_ISSUER_SEED_ENV];
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw.trim())) return null;
  return raw.trim().toLowerCase();
}
