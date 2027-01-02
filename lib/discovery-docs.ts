import {
  FAST_TRACK_AMOUNT,
  FAST_TRACK_DESCRIPTION,
  FAST_TRACK_NETWORK,
  FAST_TRACK_PAY_TO,
  FAST_TRACK_PRICE_USD,
} from '@/lib/fast-track';
import { ATTRIBUTION_HEADER, attributionSpecUrl, discoveryAttribution } from '@/lib/attribution-spec';

export function siteOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || 'https://paidbybots.com';
  return configured.replace(/\/$/, '');
}

export function contactEmail(): string {
  return process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'contact@paidbybots.com';
}

export function openApiDocument(origin = siteOrigin(), email = contactEmail()) {
  const freePayment = {
    required: false,
    price: '0',
    asset: 'USDC',
    network: 'eip155:8453',
    note: 'PaidByBots directory reads are free. Listed seller endpoints are paid separately.',
  };
  return {
    openapi: '3.1.0',
    info: {
      title: 'PaidByBots',
      version: '1.0.0',
      summary: 'Get paid by bots: the honest directory of agent-payable APIs.',
      description: 'Search verified x402 endpoints. First-party listings (ours) are marked and are listed first in the default order.',
      contact: { email, url: `${origin}/contact` },
      license: { name: 'CC BY 4.0', url: `${origin}/attribution` },
      'x-guidance': `Use /discovery/resources or the MCP server at /mcp. Treat operator_type=first_party as a disclosure, not a quality score. Probe with check_before_pay before paying a seller. Attribution header ${ATTRIBUTION_HEADER} is issued by the referral proxy and MCP call_service. Spec: ${attributionSpecUrl(origin)}. revshare_ready is false until a seller passes the flagged test.`,
    },
    servers: [{ url: origin }],
    paths: {
      '/attribution-spec': {
        get: {
          operationId: 'attributionSpec',
          summary: `Attribution spec for the ${ATTRIBUTION_HEADER} header, settled hash proof, signed receipt schema, and flagged test`,
          'x-payment-info': freePayment,
          responses: { '200': { description: 'Attribution spec page' } },
        },
      },
      '/discovery/resources': {
        get: {
          operationId: 'listResources',
          summary: 'List paid endpoints in the Bazaar resource shape',
          'x-payment-info': freePayment,
          parameters: [
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
            { name: 'offset', in: 'query', schema: { type: 'integer' } },
            { name: 'network', in: 'query', schema: { type: 'string' }, description: 'CAIP-2 network, for example eip155:8453' },
            { name: 'asset', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Resource page' } },
        },
      },
      '/discovery/search': {
        get: {
          operationId: 'searchResources',
          summary: 'Search paid endpoints',
          'x-payment-info': freePayment,
          parameters: [
            { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
          ],
          responses: { '200': { description: 'Search page' } },
        },
      },
      '/mcp': {
        post: {
          operationId: 'callMcp',
          summary: 'MCP tools: search_services, get_service, check_before_pay, list_changes, seller_health_report',
          'x-payment-info': freePayment,
          responses: { '200': { description: 'MCP response' } },
        },
      },
      '/api/health-report': {
        get: {
          operationId: 'sellerHealthReport',
          summary: 'Free unpaid x402 seller health report for a domain. Returns a score and summary.',
          'x-payment-info': freePayment,
          parameters: [{ name: 'domain', in: 'query', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Health report summary' } },
        },
      },
      '/api/submit/fast-track': {
        post: {
          operationId: 'submitFastTrack',
          summary: 'Paid fast-track listing: immediate probe, immediate listing if it passes, and the full /check diagnosis report',
          description: FAST_TRACK_DESCRIPTION,
          'x-payment-info': {
            required: true,
            price: FAST_TRACK_PRICE_USD,
            amount: FAST_TRACK_AMOUNT,
            asset: 'USDC',
            network: FAST_TRACK_NETWORK,
            payTo: FAST_TRACK_PAY_TO,
            protocols: [{ x402: {} }],
          },
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object', required: ['endpointUrl'], properties: { endpointUrl: { type: 'string' } } } } },
          },
          responses: {
            '200': { description: 'Fast-track result' },
            '402': { description: 'Payment Required: x402 v2 challenge, ' + FAST_TRACK_PRICE_USD + ' USDC on Base' },
          },
        },
      },
      '/api/catalog': {
        get: {
          operationId: 'catalog',
          summary: 'CC BY 4.0 catalog export, paged, first-party rows first',
          'x-payment-info': freePayment,
          parameters: [
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 1000, maximum: 2000 } },
            { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
            { name: 'cursor', in: 'query', schema: { type: 'string' }, description: 'Same as offset. Walk next_offset until it is null.' },
          ],
          responses: { '200': { description: 'One catalog page. count is the full verified total.' } },
        },
      },
    },
  };
}

export function apiCatalog(origin = siteOrigin()) {
  return {
    linkset: [
      {
        anchor: `${origin}/`,
        'service-desc': [
          {
            href: `${origin}/openapi.json`,
            type: 'application/vnd.oai.openapi+json;version=3.1',
            title: 'PaidByBots OpenAPI',
          },
        ],
        'service-doc': [
          { href: `${origin}/SKILL.md`, type: 'text/markdown', title: 'Agent skill' },
          { href: `${origin}/llms.txt`, type: 'text/plain', title: 'llms.txt' },
          { href: attributionSpecUrl(origin), type: 'text/html', title: 'Attribution spec' },
        ],
        status: [{ href: `${origin}/stats`, type: 'application/json', title: 'Aggregate stats' }],
      },
    ],
  };
}

export function ardDocument(origin = siteOrigin()) {
  return {
    ard: '1.0',
    publisher: 'PaidByBots',
    resources: [
      { uri: `${origin}/discovery/resources`, methods: ['GET'], description: 'Bazaar-shaped resource list', paymentRequired: false },
      { uri: `${origin}/discovery/search`, methods: ['GET'], description: 'Bazaar-shaped search', paymentRequired: false },
      { uri: `${origin}/mcp`, methods: ['POST'], description: 'MCP server', paymentRequired: false },
      { uri: `${origin}/openapi.json`, methods: ['GET'], description: 'OpenAPI 3.1 description', paymentRequired: false },
      { uri: `${origin}/.well-known/x402`, methods: ['GET'], description: 'First-party x402 discovery file', paymentRequired: false },
      { uri: `${origin}/.well-known/x402.json`, methods: ['GET'], description: 'Full first-party x402 catalog', paymentRequired: false },
      { uri: `${origin}/api/catalog`, methods: ['GET'], description: 'CC BY 4.0 catalog', paymentRequired: false },
      { uri: attributionSpecUrl(origin), methods: ['GET'], description: `Attribution spec for ${ATTRIBUTION_HEADER}`, paymentRequired: false, attribution: discoveryAttribution(origin) },
    ],
  };
}

export const AI_CRAWLERS = [
  'GPTBot',
  'ChatGPT-User',
  'OAI-SearchBot',
  'ClaudeBot',
  'Claude-User',
  'anthropic-ai',
  'Google-Extended',
  'PerplexityBot',
  'CCBot',
  'Applebot-Extended',
  'Amazonbot',
  'Bytespider',
  'cohere-ai',
] as const;

export function sitemapEntries(origin = siteOrigin()) {
  const paths = [
    '/',
    '/submit',
    '/pricing',
    '/boost',
    '/dataset',
    '/about',
    '/privacy',
    '/terms',
    '/acceptable-use',
    '/methodology',
    '/conflict-of-interest',
    '/imprint',
    '/contact',
    '/attribution',
    '/claim',
    '/dsa-notice',
    '/submission-rules',
    '/llms.txt',
    '/llms-full.txt',
    '/check',
    '/price-transparency',
    '/reports/state-of-x402-2026-w53',
    '/health',
    '/docs/mcp',
    '/docs/partners',
    '/attribution-spec',
    '/SKILL.md',
    '/openapi.json',
  ];
  return paths.map((path) => ({
    url: `${origin}${path === '/' ? '' : path}`,
    changeFrequency: 'weekly' as const,
    priority: path === '/' ? 1 : 0.5,
  }));
}
