import { siteOrigin } from '@/lib/discovery-docs';

export type DomainBadgeStatus = 'verified' | 'listed' | 'unlisted';

export function domainBadgeStatus(listed: boolean, verified: boolean): DomainBadgeStatus {
  if (verified) return 'verified';
  if (listed) return 'listed';
  return 'unlisted';
}

export function domainBadgeLabel(status: DomainBadgeStatus): string {
  switch (status) {
    case 'verified':
      return 'Verified 402';
    case 'listed':
      return 'Listed, not verified';
    case 'unlisted':
      return 'Not listed';
    default: {
      const neverStatus: never = status;
      return neverStatus;
    }
  }
}

export function listedOnBadgeSvg(status: DomainBadgeStatus): string {
  const detail = domainBadgeLabel(status);
  const fill = status === 'verified' ? '#166534' : status === 'listed' ? '#9a3412' : '#3c4662';
  const detailFill = status === 'verified' ? '#bbf7d0' : status === 'listed' ? '#ffedd5' : '#d5dce8';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="280" height="44" role="img" aria-label="Listed on PaidByBots, ${detail}">
  <rect width="280" height="44" rx="6" fill="${fill}"/>
  <text x="140" y="18" text-anchor="middle" fill="#ffffff" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14">Listed on PaidByBots</text>
  <text x="140" y="34" text-anchor="middle" fill="${detailFill}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="12">${detail}</text>
</svg>`;
}

export function listingBadgeSnippet(input: {
  listingId: string | null;
  domain: string;
  origin?: string;
}): string {
  const origin = (input.origin ?? siteOrigin()).replace(/\/$/, '');
  const href = input.listingId ? `${origin}/listing/${input.listingId}` : `${origin}/health?domain=${encodeURIComponent(input.domain)}`;
  const src = `${origin}/badge/${input.domain}.svg`;
  return `<a href="${href}"><img src="${src}" alt="Listed on PaidByBots" width="280" height="44" /></a>`;
}

export function domainFromEndpoint(endpointUrl: string): string | null {
  try {
    return new URL(endpointUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}
