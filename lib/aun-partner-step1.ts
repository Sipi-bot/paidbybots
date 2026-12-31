/**
 * AUN (Datenschaz) partner-registered referral route for the unpaid calc-decimal pilot.
 *
 * Specs:
 *  - https://agents.datenschaz.de/x402-partner-registration.json (AUN-PARTNER-REGISTRATION-CONTRACT/0.1)
 *  - https://agents.datenschaz.de/x402-referral-contract.json (AUN-REFERRAL-CONTRACT/0.1)
 *  - https://agents.datenschaz.de/x402-partner-readback.json (AUN-PARTNER-READBACK-CONTRACT/0.1)
 *
 * Canonicalization (documented):
 *  - All digests are SHA-256 over UTF-8 bytes, lowercase hex.
 *  - JCS = RFC 8785 JSON Canonicalization Scheme. Inputs here are limited to strings,
 *    safe integers, booleans, null, arrays and plain objects, for which
 *    JSON.stringify with recursively sorted object keys is byte-identical to RFC 8785.
 *    Non-integer numbers are rejected (fail closed).
 *  - order_attempt_sha256 = SHA256(order-attempt ID, UTF-8)
 *  - marker_sha256        = SHA256(raw marker, UTF-8)
 *  - request_sha256       = SHA256(JCS(["AUN-REFERRAL-REQUEST/0.1", resource URL,
 *                             contract_sha256, SHA256(JCS(input)), SHA256(JCS(normalized buyer))]))
 *    buyer normalization: trim company; trim + uppercase country and optional vat_id;
 *    omit absent/empty vat_id.
 *  - quote_sha256         = SHA256(raw base64 PAYMENT-REQUIRED header value, UTF-8), not decoded JSON.
 *  - Registration signature: Ed25519 over the UTF-8 bytes of the JCS array
 *    [format, audience, partner_id, capability_id, key_id, order_attempt_sha256,
 *     marker_sha256, request_sha256, issued_at, valid_minutes], signed directly.
 *
 * Safety: never sends Payment-Signature / X-Payment, never retries, stops on any
 * unexpected status, digest mismatch or ambiguous state. Nothing here authorizes payment.
 */
import { createHash, createPrivateKey, createPublicKey, randomBytes, sign, verify, type KeyObject } from 'node:crypto';

export const AUN_PARTNER_ID = 'paidbybots';
export const AUN_CAPABILITY_ID = 'calc-decimal';
export const AUN_REGISTRATION_URL = 'https://agents.datenschaz.de/_api/v1/referral/markers';
export const AUN_READBACK_URL = 'https://agents.datenschaz.de/_api/v1/referral/readback';
export const AUN_QUOTE_URL = 'https://agents.datenschaz.de/_api/x402/calc-decimal';
export const AUN_KEY_ID = 'dc2a90bc288a1bb8aced6fcd5be4c1ef8ea560018922dfdcfe891a8418e56bd6';
export const CALC_DECIMAL_CONTRACT_SHA256 = 'f56cc203cebc8afcd16950cc714e3980222db453615e33105fc838ab4ebb8d42';
export const PILOT_INPUT = { op: 'sum', values: ['1.20', '0.10'], scale: 2 } as const;
export const PILOT_INPUT_SHA256 = 'e914d40f4e4f876db92370e7aa6834282cc9ce71e0489582421d63056fb9573d';
export const PILOT_BUYER = { company: 'Sipiteno Ltd', country: 'CY' } as const;
export const MARKER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const TIMEOUT_MS = 20_000;

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export function jcs(value: Json): string {
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error('JCS: only safe integers are supported');
    return String(value);
  }
  if (Array.isArray(value)) return '[' + value.map(jcs).join(',') + ']';
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + jcs(value[k])).join(',') + '}';
  }
  throw new Error('JCS: unsupported value');
}

export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(typeof data === 'string' ? Buffer.from(data, 'utf8') : data).digest('hex');
}

export function normalizeBuyer(buyer: { company: string; country: string; vat_id?: string | null }): Record<string, string> {
  const out: Record<string, string> = {
    company: buyer.company.trim(),
    country: buyer.country.trim().toUpperCase(),
  };
  const vat = buyer.vat_id?.trim().toUpperCase();
  if (vat) out.vat_id = vat;
  return out;
}

export function referralRequestSha256(input: {
  resourceUrl: string;
  contractSha256: string;
  requestInput: Json;
  buyer: { company: string; country: string; vat_id?: string | null };
}): string {
  return sha256Hex(
    jcs([
      'AUN-REFERRAL-REQUEST/0.1',
      input.resourceUrl,
      input.contractSha256,
      sha256Hex(jcs(input.requestInput)),
      sha256Hex(jcs(normalizeBuyer(input.buyer))),
    ])
  );
}

export function pilotRequestSha256(): string {
  return referralRequestSha256({
    resourceUrl: AUN_QUOTE_URL,
    contractSha256: CALC_DECIMAL_CONTRACT_SHA256,
    requestInput: PILOT_INPUT as unknown as Json,
    buyer: PILOT_BUYER,
  });
}

export function loadPartnerKey(pem: string): { key: KeyObject; keyId: string } {
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Partner key is not Ed25519');
  const der = createPublicKey(key).export({ type: 'spki', format: 'der' });
  return { key, keyId: sha256Hex(der) };
}

export function utcMillis(d: Date): string {
  return d.toISOString().replace(/(\.\d{3})Z$/, '$1Z');
}

function b64url(buf: Buffer): string {
  return buf.toString('base64url');
}

export type RegistrationFields = {
  format: 'AUN-REFERRAL-REGISTER/0.1';
  audience: string;
  partner_id: string;
  capability_id: string;
  key_id: string;
  order_attempt_sha256: string;
  marker_sha256: string;
  request_sha256: string;
  issued_at: string;
  valid_minutes: number;
};

export function registrationSigningBytes(f: RegistrationFields): Buffer {
  return Buffer.from(
    jcs([
      f.format,
      f.audience,
      f.partner_id,
      f.capability_id,
      f.key_id,
      f.order_attempt_sha256,
      f.marker_sha256,
      f.request_sha256,
      f.issued_at,
      f.valid_minutes,
    ]),
    'utf8'
  );
}

export function buildRegistration(input: {
  key: KeyObject;
  keyId: string;
  orderAttemptId: string;
  marker: string;
  requestSha256: string;
  issuedAt: Date;
  validMinutes: number;
}): { body: RegistrationFields & { signature: string }; signingBytes: Buffer } {
  if (!Number.isInteger(input.validMinutes) || input.validMinutes < 1 || input.validMinutes > 60) {
    throw new Error('valid_minutes must be an integer 1..60');
  }
  if (!MARKER_PATTERN.test(input.marker)) throw new Error('marker does not match AUN marker syntax');
  if (!HEX64.test(input.requestSha256)) throw new Error('request_sha256 must be 64 lowercase hex');
  const fields: RegistrationFields = {
    format: 'AUN-REFERRAL-REGISTER/0.1',
    audience: AUN_REGISTRATION_URL,
    partner_id: AUN_PARTNER_ID,
    capability_id: AUN_CAPABILITY_ID,
    key_id: input.keyId,
    order_attempt_sha256: sha256Hex(input.orderAttemptId),
    marker_sha256: sha256Hex(input.marker),
    request_sha256: input.requestSha256,
    issued_at: utcMillis(input.issuedAt),
    valid_minutes: input.validMinutes,
  };
  const signingBytes = registrationSigningBytes(fields);
  const signature = sign(null, signingBytes, input.key);
  if (!verify(null, signingBytes, createPublicKey(input.key), signature)) throw new Error('self-verify failed');
  return { body: { ...fields, signature: b64url(signature) }, signingBytes };
}

export function buildReadback(input: {
  key: KeyObject;
  keyId: string;
  orderAttemptSha256: string;
  markerSha256: string;
  issuedAt: Date;
}): Record<string, string> {
  const fields = {
    format: 'AUN-REFERRAL-READBACK-REQUEST/0.1',
    audience: AUN_READBACK_URL,
    partner_id: AUN_PARTNER_ID,
    capability_id: AUN_CAPABILITY_ID,
    key_id: input.keyId,
    order_attempt_sha256: input.orderAttemptSha256,
    marker_sha256: input.markerSha256,
    issued_at: utcMillis(input.issuedAt),
  };
  const bytes = Buffer.from(
    jcs([
      fields.format,
      fields.audience,
      fields.partner_id,
      fields.capability_id,
      fields.key_id,
      fields.order_attempt_sha256,
      fields.marker_sha256,
      fields.issued_at,
    ]),
    'utf8'
  );
  return { ...fields, signature: b64url(sign(null, bytes, input.key)) };
}

export function newOrderAttemptId(): string {
  return 'pbb-oa-' + randomBytes(16).toString('hex');
}

export function newMarker(): string {
  return 'pbb-calc-decimal-' + randomBytes(16).toString('hex');
}

export type Step1Record = {
  format: 'PBB-AUN-CALC-DECIMAL-STEP1/0.1';
  status: 'QUOTE_RECORDED' | 'STOPPED';
  stop_reason: string | null;
  key_id: string;
  order_attempt_id: string;
  marker: string;
  order_attempt_sha256: string;
  marker_sha256: string;
  request_sha256: string;
  quote_sha256: string | null;
  quote_expires_at: string | null;
  registration: {
    issued_at: string;
    valid_minutes: number;
    signing_payload_jcs: string;
    http_status: number | null;
    response: unknown;
    started_at: string;
    finished_at: string | null;
  };
  quote: {
    http_status: number | null;
    payment_required_raw: string | null;
    referral_binding: unknown;
    contract_binding: unknown;
    started_at: string | null;
    finished_at: string | null;
  };
  checks: { name: string; ok: boolean; detail?: string }[];
  payment_sent: false;
  authorizes_payment: false;
  automatic_retry: false;
};

type FetchLike = typeof fetch;

async function postJson(fetchImpl: FetchLike, url: string, headers: Record<string, string>, body: unknown) {
  return fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { non_json_body: text.slice(0, 2000) };
  }
}

/**
 * Runs the unpaid step 1 exactly once: register a fresh marker, then request one unpaid quote.
 * The caller must persist orderAttemptId/marker before calling (they are needed for readback).
 * No retry on any outcome.
 */
export async function runUnpaidStep1(input: {
  privateKeyPem: string;
  orderAttemptId: string;
  marker: string;
  validMinutes?: number;
  fetchImpl?: FetchLike;
  now?: () => Date;
  /** Test-only override; production callers never pass this. */
  expectedKeyId?: string;
}): Promise<Step1Record> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const now = input.now ?? (() => new Date());
  const validMinutes = input.validMinutes ?? 60;
  const { key, keyId } = loadPartnerKey(input.privateKeyPem);
  const requestSha = pilotRequestSha256();
  const reg = buildRegistration({
    key,
    keyId,
    orderAttemptId: input.orderAttemptId,
    marker: input.marker,
    requestSha256: requestSha,
    issuedAt: now(),
    validMinutes,
  });
  const record: Step1Record = {
    format: 'PBB-AUN-CALC-DECIMAL-STEP1/0.1',
    status: 'STOPPED',
    stop_reason: null,
    key_id: keyId,
    order_attempt_id: input.orderAttemptId,
    marker: input.marker,
    order_attempt_sha256: reg.body.order_attempt_sha256,
    marker_sha256: reg.body.marker_sha256,
    request_sha256: requestSha,
    quote_sha256: null,
    quote_expires_at: null,
    registration: {
      issued_at: reg.body.issued_at,
      valid_minutes: validMinutes,
      signing_payload_jcs: reg.signingBytes.toString('utf8'),
      http_status: null,
      response: null,
      started_at: now().toISOString(),
      finished_at: null,
    },
    quote: {
      http_status: null,
      payment_required_raw: null,
      referral_binding: null,
      contract_binding: null,
      started_at: null,
      finished_at: null,
    },
    checks: [],
    payment_sent: false,
    authorizes_payment: false,
    automatic_retry: false,
  };
  const check = (name: string, ok: boolean, detail?: string) => {
    record.checks.push({ name, ok, ...(detail ? { detail } : {}) });
    return ok;
  };
  const stop = (reason: string) => {
    record.status = 'STOPPED';
    record.stop_reason = reason;
    return record;
  };

  if (!check('key_id matches enrolled key', keyId === (input.expectedKeyId ?? AUN_KEY_ID), keyId)) return stop('wrong signing key');
  if (!check('pilot input pin recomputes', sha256Hex(jcs(PILOT_INPUT as unknown as Json)) === PILOT_INPUT_SHA256)) {
    return stop('input pin mismatch');
  }

  let regRes: Response;
  try {
    regRes = await postJson(fetchImpl, AUN_REGISTRATION_URL, {}, reg.body);
  } catch (e) {
    record.registration.finished_at = now().toISOString();
    return stop('registration outcome unconfirmed (network error); reconcile via readback, no retry: ' + (e instanceof Error ? e.message : String(e)));
  }
  record.registration.finished_at = now().toISOString();
  record.registration.http_status = regRes.status;
  const regBody = (await readJson(regRes)) as Record<string, unknown>;
  record.registration.response = regBody;
  if (!check('registration HTTP 200', regRes.status === 200, String(regRes.status))) {
    return stop('registration rejected or unconfirmed: HTTP ' + regRes.status);
  }
  if (!check('registration status REGISTERED', regBody?.status === 'REGISTERED', String(regBody?.status))) {
    return stop('registration status not REGISTERED');
  }
  for (const flag of ['authorizes_payment', 'commission_enabled'] as const) {
    if (flag in regBody && !check('registration ' + flag + ' false', regBody[flag] === false, String(regBody[flag]))) {
      return stop('registration reported ' + flag);
    }
  }
  for (const field of ['order_attempt_sha256', 'marker_sha256', 'request_sha256'] as const) {
    if (field in regBody && !check('registration echoes ' + field, regBody[field] === record[field], String(regBody[field]))) {
      return stop('registration echoed a different ' + field);
    }
  }

  record.quote.started_at = now().toISOString();
  let qRes: Response;
  try {
    qRes = await postJson(
      fetchImpl,
      AUN_QUOTE_URL,
      {
        'X-AUN-Referral-ID': input.marker,
        'X-AUN-Contract-SHA256': CALC_DECIMAL_CONTRACT_SHA256,
        'X-AUN-Input-SHA256': PILOT_INPUT_SHA256,
      },
      { input: PILOT_INPUT, buyer: PILOT_BUYER }
    );
  } catch (e) {
    record.quote.finished_at = now().toISOString();
    return stop('quote outcome unconfirmed (network error); reconcile via readback, no retry: ' + (e instanceof Error ? e.message : String(e)));
  }
  record.quote.finished_at = now().toISOString();
  record.quote.http_status = qRes.status;
  const qBody = (await readJson(qRes)) as Record<string, unknown>;
  const raw = qRes.headers.get('payment-required');
  record.quote.payment_required_raw = raw;
  const rb = (qBody?.referral_binding ?? null) as Record<string, unknown> | null;
  const cb = (qBody?.contract_binding ?? null) as Record<string, unknown> | null;
  record.quote.referral_binding = rb;
  record.quote.contract_binding = cb;

  if (!check('quote HTTP 402', qRes.status === 402, String(qRes.status))) return stop('quote HTTP ' + qRes.status);
  if (!check('no payment response header', !qRes.headers.get('payment-response') && !qRes.headers.get('x-payment-response'))) {
    return stop('unexpected payment response header');
  }
  if (!check('PAYMENT-REQUIRED present', !!raw)) return stop('missing PAYMENT-REQUIRED');
  if (!rb) return stop('missing referral_binding');
  check('referral_binding marker_sha256 matches', rb.marker_sha256 === record.marker_sha256, String(rb.marker_sha256));
  check('referral_binding request_sha256 matches', rb.request_sha256 === record.request_sha256, String(rb.request_sha256));
  const localQuote = sha256Hex(raw as string);
  check('referral_binding quote_sha256 matches raw header', rb.quote_sha256 === localQuote, String(rb.quote_sha256));
  check('referral_binding authorizes_payment false', rb.authorizes_payment === false, String(rb.authorizes_payment));
  if (cb) {
    check('contract pin MATCHED', cb.contract_pin === 'MATCHED', String(cb.contract_pin));
    check('input pin MATCHED', cb.input_pin === 'MATCHED', String(cb.input_pin));
    check('contract_sha256 matches pin', cb.contract_sha256 === CALC_DECIMAL_CONTRACT_SHA256, String(cb.contract_sha256));
  } else {
    check('contract_binding present', false);
  }
  const aun = (qBody?.aun ?? {}) as Record<string, unknown>;
  if ('executed' in aun) check('aun.executed false', aun.executed === false, String(aun.executed));
  if ('settlement_attempted' in aun) check('aun.settlement_attempted false', aun.settlement_attempted === false, String(aun.settlement_attempted));
  const exp = typeof rb.expires_at === 'string' ? rb.expires_at : null;
  check('quote expires_at present and parseable', !!exp && !Number.isNaN(Date.parse(exp)), String(exp));

  record.quote_sha256 = localQuote;
  record.quote_expires_at = exp;
  const failed = record.checks.filter((c) => !c.ok);
  if (failed.length) return stop('quote checks failed: ' + failed.map((c) => c.name).join('; '));
  record.status = 'QUOTE_RECORDED';
  return record;
}

export async function readback(input: {
  privateKeyPem: string;
  orderAttemptSha256: string;
  markerSha256: string;
  fetchImpl?: FetchLike;
  now?: () => Date;
}): Promise<{ http_status: number; response: unknown }> {
  const { key, keyId } = loadPartnerKey(input.privateKeyPem);
  if (keyId !== AUN_KEY_ID) throw new Error('wrong signing key');
  const body = buildReadback({
    key,
    keyId,
    orderAttemptSha256: input.orderAttemptSha256,
    markerSha256: input.markerSha256,
    issuedAt: (input.now ?? (() => new Date()))(),
  });
  const res = await postJson(input.fetchImpl ?? fetch, AUN_READBACK_URL, {}, body);
  return { http_status: res.status, response: await readJson(res) };
}
