export const UTM_STORAGE_KEY = 'pbb_utm';

export const UTM_PARAM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
] as const;

export type UtmParamKey = (typeof UTM_PARAM_KEYS)[number];

export type UtmFields = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  sourcePage: string | null;
};

const EMPTY_UTM: UtmFields = {
  utmSource: null,
  utmMedium: null,
  utmCampaign: null,
  utmContent: null,
  utmTerm: null,
  sourcePage: null,
};

const FIELD_BY_PARAM: Record<UtmParamKey, keyof Omit<UtmFields, 'sourcePage'>> = {
  utm_source: 'utmSource',
  utm_medium: 'utmMedium',
  utm_campaign: 'utmCampaign',
  utm_content: 'utmContent',
  utm_term: 'utmTerm',
};

export function sanitizeUtmValue(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, 200);
  if (!trimmed) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeSourcePage(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, 200);
  if (!trimmed.startsWith('/')) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  return trimmed;
}

export function emptyUtmFields(): UtmFields {
  return { ...EMPTY_UTM };
}

export function utmFromSearchParams(params: URLSearchParams): UtmFields {
  const fields = emptyUtmFields();
  for (const key of UTM_PARAM_KEYS) {
    fields[FIELD_BY_PARAM[key]] = sanitizeUtmValue(params.get(key));
  }
  return fields;
}

export function hasUtmValues(fields: UtmFields): boolean {
  return Boolean(
    fields.utmSource || fields.utmMedium || fields.utmCampaign || fields.utmContent || fields.utmTerm
  );
}

export function utmFromUnknown(input: Record<string, unknown> | null | undefined): UtmFields {
  const record = input ?? {};
  return {
    utmSource: sanitizeUtmValue(record.utmSource ?? record.utm_source),
    utmMedium: sanitizeUtmValue(record.utmMedium ?? record.utm_medium),
    utmCampaign: sanitizeUtmValue(record.utmCampaign ?? record.utm_campaign),
    utmContent: sanitizeUtmValue(record.utmContent ?? record.utm_content),
    utmTerm: sanitizeUtmValue(record.utmTerm ?? record.utm_term),
    sourcePage: sanitizeSourcePage(record.sourcePage ?? record.source_page ?? record.landing_path),
  };
}

export function mergeUtmFields(primary: UtmFields, fallback: UtmFields): UtmFields {
  return {
    utmSource: primary.utmSource ?? fallback.utmSource,
    utmMedium: primary.utmMedium ?? fallback.utmMedium,
    utmCampaign: primary.utmCampaign ?? fallback.utmCampaign,
    utmContent: primary.utmContent ?? fallback.utmContent,
    utmTerm: primary.utmTerm ?? fallback.utmTerm,
    sourcePage: primary.sourcePage ?? fallback.sourcePage,
  };
}

export function readStoredUtm(): UtmFields {
  if (typeof window === 'undefined') return emptyUtmFields();
  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
    if (!raw) return emptyUtmFields();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyUtmFields();
    return utmFromUnknown(parsed as Record<string, unknown>);
  } catch {
    return emptyUtmFields();
  }
}

export function captureUtmFromLocation(
  search = typeof window === 'undefined' ? '' : window.location.search,
  pathname = typeof window === 'undefined' ? '' : window.location.pathname
): UtmFields {
  const fromUrl = utmFromSearchParams(new URLSearchParams(search.startsWith('?') ? search.slice(1) : search));
  fromUrl.sourcePage = sanitizeSourcePage(pathname);
  if (hasUtmValues(fromUrl) && typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(fromUrl));
    } catch {
      // Ignore quota or private-mode storage failures.
    }
    return fromUrl;
  }
  return mergeUtmFields(fromUrl, readStoredUtm());
}
