import { normalizeLeadEmail } from '@/lib/seller-lead';
import { utmFromUnknown, type UtmFields } from '@/lib/utm';

export const BOOST_LEAD_SOURCE_PAGE = '/boost';
export const BOOST_LEAD_NO_DOMAIN = 'not-provided';
export const BOOST_LEAD_CONSENT_LABEL =
  'Email me about PaidByBots listing options. I can ask to be removed at any time.';

export type BoostLeadInput = {
  email: string;
  domain: string;
  consent: true;
} & UtmFields;

function normalizeDomain(value: unknown): string {
  if (typeof value !== 'string') return BOOST_LEAD_NO_DOMAIN;
  let domain = value.trim().toLowerCase();
  if (!domain) return BOOST_LEAD_NO_DOMAIN;
  domain = domain.replace(/^https?:\/\//, '').split('/')[0] ?? '';
  if (!domain || domain.length > 253 || !/^[a-z0-9.-]+$/.test(domain)) return BOOST_LEAD_NO_DOMAIN;
  return domain;
}

export function validateBoostLead(input: Record<string, unknown>):
  | { ok: true; value: BoostLeadInput }
  | { ok: false; error: string } {
  if (input.consent !== true) {
    return { ok: false, error: 'Please tick the box so we may email you.' };
  }
  if (typeof input.email !== 'string') return { ok: false, error: 'Email is required.' };
  const email = normalizeLeadEmail(input.email);
  if (!email) return { ok: false, error: 'Enter a valid email.' };
  const utm = utmFromUnknown(input);
  return {
    ok: true,
    value: {
      email,
      domain: normalizeDomain(input.domain),
      consent: true,
      ...utm,
      sourcePage: BOOST_LEAD_SOURCE_PAGE,
    },
  };
}
