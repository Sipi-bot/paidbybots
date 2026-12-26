import { siteOrigin } from '@/lib/discovery-docs';

export function companyName(): string {
  return process.env.NEXT_PUBLIC_COMPANY_NAME || 'Sipiteno Ltd';
}

export function siteName(): string {
  return process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
}

export function organizationJsonLd() {
  const origin = siteOrigin();
  return {
    '@type': 'Organization',
    name: companyName(),
    url: origin,
    brand: { '@type': 'Brand', name: siteName() },
  };
}

export function websiteJsonLd() {
  const origin = siteOrigin();
  return {
    '@type': 'WebSite',
    name: siteName(),
    url: origin,
    publisher: { '@type': 'Organization', name: companyName() },
    potentialAction: {
      '@type': 'SearchAction',
      target: `${origin}/?search={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function datasetJsonLd(verifiedCount: number) {
  const origin = siteOrigin();
  return {
    '@type': 'Dataset',
    name: `${siteName()} verified x402 directory`,
    description: 'Verified agent-payable APIs that return HTTP 402 with x402 payment terms. Listing is free.',
    url: origin,
    creator: { '@type': 'Organization', name: companyName() },
    license: `${origin}/attribution`,
    isAccessibleForFree: true,
    size: verifiedCount,
  };
}

export function webApiJsonLd(listing: {
  name: string | null;
  description: string | null;
  endpointUrl: string;
  category: string | null;
}) {
  const origin = siteOrigin();
  return {
    '@context': 'https://schema.org',
    '@type': 'WebAPI',
    name: listing.name || listing.endpointUrl,
    description: listing.description || undefined,
    url: listing.endpointUrl,
    documentation: origin,
    provider: { '@type': 'Organization', name: companyName(), url: origin },
    category: listing.category || undefined,
    isAccessibleForFree: false,
  };
}

export function graphJsonLd(nodes: unknown[]) {
  return { '@context': 'https://schema.org', '@graph': nodes };
}
