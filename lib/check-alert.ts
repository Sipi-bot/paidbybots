import { normalizeLeadEmail } from '@/lib/seller-lead';

export const CHECK_ALERT_SOURCE_PAGE = '/check';
export const CHECK_ALERT_NO_DOMAIN = 'not-provided';
export const CHECK_ALERT_CONSENT_LABEL =
  'Yes, email me free if this endpoint\'s 402 wallet or payment terms break. Sipiteno Ltd uses this email only to contact me about this endpoint. I can ask to be removed at any time.';

export type CheckAlertInput = {
  email: string;
  domain: string;
  consent: true;
  sourcePage: string;
};

function domainFromUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return CHECK_ALERT_NO_DOMAIN;
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();
    if (!host || host.length > 253 || !/^[a-z0-9.-]+$/.test(host)) return CHECK_ALERT_NO_DOMAIN;
    return host;
  } catch {
    return CHECK_ALERT_NO_DOMAIN;
  }
}

export function validateCheckAlert(input: Record<string, unknown>):
  | { ok: true; value: CheckAlertInput }
  | { ok: false; error: string } {
  if (input.consent !== true) {
    return { ok: false, error: 'Please tick the box so we may email you about this endpoint.' };
  }
  if (typeof input.email !== 'string') return { ok: false, error: 'Email is required.' };
  const email = normalizeLeadEmail(input.email);
  if (!email) return { ok: false, error: 'Enter a valid email.' };
  return {
    ok: true,
    value: {
      email,
      domain: domainFromUrl(input.url),
      consent: true,
      sourcePage: CHECK_ALERT_SOURCE_PAGE,
    },
  };
}
