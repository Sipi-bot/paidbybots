import type { MetadataRoute } from 'next';
import { AI_CRAWLERS, siteOrigin } from '@/lib/discovery-docs';

export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  const allowAll = { allow: '/' as const };
  return {
    rules: [
      { userAgent: '*', ...allowAll },
      ...AI_CRAWLERS.map((userAgent) => ({ userAgent, ...allowAll })),
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
