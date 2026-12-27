import { AI_CRAWLERS, apiCatalog, ardDocument, openApiDocument, sitemapEntries } from '@/lib/discovery-docs';

describe('discovery documents', () => {
  const origin = 'https://paidbybots.com';

  it('publishes OpenAPI with guidance, contact, and free x-payment-info', () => {
    const doc = openApiDocument(origin, 'contact@paidbybots.com');
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.info['x-guidance']).toContain('first_party');
    expect(doc.info.contact.email).toBe('contact@paidbybots.com');
    const resources = doc.paths['/discovery/resources'].get['x-payment-info'];
    expect(resources.required).toBe(false);
    expect(resources.price).toBe('0');
    expect(doc.info['x-guidance']).toContain('X-PaidByBots-Ref');
    expect(doc.paths['/attribution-spec'].get.operationId).toBe('attributionSpec');
  });

  it('publishes an RFC 9727 linkset catalog', () => {
    const catalog = apiCatalog(origin);
    const anchor = catalog.linkset[0];
    expect(anchor?.anchor).toBe('https://paidbybots.com/');
    expect(anchor?.['service-desc'][0]?.href).toBe('https://paidbybots.com/openapi.json');
    expect(anchor?.['service-desc'][0]?.type).toContain('openapi');
  });

  it('lists directory resources in ard.json', () => {
    const uris = ardDocument(origin).resources.map((resource) => resource.uri);
    expect(uris).toContain('https://paidbybots.com/discovery/resources');
    expect(uris).toContain('https://paidbybots.com/mcp');
    expect(uris).toContain('https://paidbybots.com/.well-known/x402');
    expect(uris).toContain('https://paidbybots.com/attribution-spec');
  });

  it('allows named AI crawlers and points the sitemap at public pages', () => {
    expect(AI_CRAWLERS).toEqual(expect.arrayContaining(['GPTBot', 'ClaudeBot', 'PerplexityBot', 'CCBot']));
    const urls = sitemapEntries(origin).map((entry) => entry.url);
    expect(urls).toContain('https://paidbybots.com');
    expect(urls).toContain('https://paidbybots.com/terms');
    expect(urls).toContain('https://paidbybots.com/openapi.json');
    expect(urls).toContain('https://paidbybots.com/check');
    expect(urls).toContain('https://paidbybots.com/health');
    expect(urls).toContain('https://paidbybots.com/pricing');
    expect(urls).toContain('https://paidbybots.com/dataset');
    expect(urls).toContain('https://paidbybots.com/docs/mcp');
    expect(urls).toContain('https://paidbybots.com/docs/partners');
    expect(urls).toContain('https://paidbybots.com/llms-full.txt');
    expect(urls).toContain('https://paidbybots.com/contact');
    expect(urls).toContain('https://paidbybots.com/attribution-spec');
  });
});
