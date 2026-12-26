import { utmFromUnknown, type UtmFields } from '@/lib/utm';

export const SELLER_LEAD_CONSENT_LABEL =
  'Email me this report and occasional PaidByBots updates';

export type SellerLeadInput = {
  email: string;
  domain: string;
  score: number;
  consent: boolean;
} & UtmFields;

export function normalizeLeadEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length < 5 || email.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function validateSellerLead(input: {
  email?: unknown;
  domain?: unknown;
  consent?: unknown;
  score?: unknown;
  utmSource?: unknown;
  utmMedium?: unknown;
  utmCampaign?: unknown;
  utmContent?: unknown;
  utmTerm?: unknown;
  sourcePage?: unknown;
  utm_source?: unknown;
  utm_medium?: unknown;
  utm_campaign?: unknown;
  utm_content?: unknown;
  utm_term?: unknown;
  source_page?: unknown;
  landing_path?: unknown;
}): { ok: true; value: SellerLeadInput } | { ok: false; error: string } {
  if (input.consent !== true) {
    return { ok: false, error: 'Consent is required to email the report.' };
  }
  if (typeof input.email !== 'string') return { ok: false, error: 'email is required' };
  const email = normalizeLeadEmail(input.email);
  if (!email) return { ok: false, error: 'email is invalid' };
  if (typeof input.domain !== 'string' || !input.domain.trim()) {
    return { ok: false, error: 'domain is required' };
  }
  const score = typeof input.score === 'number' && Number.isFinite(input.score) ? Math.round(input.score) : 0;
  const utm = utmFromUnknown(input as Record<string, unknown>);
  return {
    ok: true,
    value: {
      email,
      domain: input.domain.trim().toLowerCase(),
      score: Math.min(100, Math.max(0, score)),
      consent: true,
      ...utm,
    },
  };
}

export type SellerLeadDb = {
  sellerLead: {
    create: (args: {
      data: {
        email: string;
        domain: string;
        score: number;
        consent: boolean;
        utmSource: string | null;
        utmMedium: string | null;
        utmCampaign: string | null;
        utmContent: string | null;
        utmTerm: string | null;
        sourcePage: string | null;
      };
    }) => Promise<{ id: string }>;
  };
};

export async function storeSellerLead(db: SellerLeadDb, input: SellerLeadInput): Promise<{ id: string }> {
  return db.sellerLead.create({
    data: {
      email: input.email,
      domain: input.domain,
      score: input.score,
      consent: input.consent,
      utmSource: input.utmSource,
      utmMedium: input.utmMedium,
      utmCampaign: input.utmCampaign,
      utmContent: input.utmContent,
      utmTerm: input.utmTerm,
      sourcePage: input.sourcePage,
    },
  });
}
