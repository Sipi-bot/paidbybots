import {
  BSC_NETWORK,
  BSC_USDC,
  buildHealthFixes,
  fullHealthReport,
  lookupDirectoryPresence,
  publicHealthSummary,
  runSellerHealthReport,
  sampleResourceUrls,
  scoreHealthChecks,
  type HealthChecks,
} from '@/lib/health-report';
import { domainBadgeStatus, listedOnBadgeSvg, listingBadgeSnippet } from '@/lib/domain-badge';
import { healthRateDecision } from '@/lib/health-rate-limit';
import {
  assertPublicHttpsUrl,
  isBlockedIp,
  parseSellerDomain,
  safeHttpsFetch,
} from '@/lib/health-ssrf';
import { storeSellerLead, validateSellerLead } from '@/lib/seller-lead';
import { captureUtmFromLocation, utmFromSearchParams, utmFromUnknown } from '@/lib/utm';

const publicLookup = async () => [{ address: '1.1.1.1', family: 4 }];

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function paymentRequiredHeader() {
  return Buffer.from(
    JSON.stringify({
      x402Version: 2,
      accepts: [
        {
          network: 'eip155:8453',
          asset: 'USDC',
          amount: '10000',
          payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
        },
        {
          network: BSC_NETWORK,
          asset: BSC_USDC,
          amount: '10000000000000000',
          payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
        },
      ],
    })
  ).toString('base64');
}

describe('seller domain parsing and SSRF', () => {
  it('accepts a hostname and rejects private targets', () => {
    expect(parseSellerDomain('API.Example.com')).toEqual({ ok: true, domain: 'api.example.com' });
    expect(parseSellerDomain('https://api.example.com/v1').ok).toBe(true);
    expect(parseSellerDomain('127.0.0.1').ok).toBe(false);
    expect(parseSellerDomain('localhost').ok).toBe(false);
    expect(isBlockedIp('10.0.0.8')).toBe(true);
    expect(isBlockedIp('192.168.1.1')).toBe(true);
    expect(isBlockedIp('169.254.1.1')).toBe(true);
    expect(isBlockedIp('127.0.0.1')).toBe(true);
    expect(isBlockedIp('8.8.8.8')).toBe(false);
  });

  it('refuses http, credentialed URLs, and hosts that resolve privately', async () => {
    expect((await assertPublicHttpsUrl('http://api.example.com', publicLookup)).ok).toBe(false);
    expect((await assertPublicHttpsUrl('https://user:pass@api.example.com', publicLookup)).ok).toBe(false);
    const privateLookup = async () => [{ address: '10.1.2.3', family: 4 }];
    expect((await assertPublicHttpsUrl('https://api.example.com', privateLookup)).ok).toBe(false);
  });

  it('does not follow a redirect onto a private address', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      if (String(url).includes('example.com')) {
        return new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/secret' } });
      }
      return jsonResponse(200, { ok: true });
    }) as unknown as typeof fetch;

    const result = await safeHttpsFetch('https://api.example.com/.well-known/x402', {
      fetchImpl,
      lookup: publicLookup,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.blocked).toBe(true);
  });
});

describe('seller health checker', () => {
  it('samples at most five same-domain https resources', () => {
    const urls = sampleResourceUrls(
      {
        version: 1,
        resources: [
          { url: 'https://api.example.com/a' },
          { url: 'https://api.example.com/b' },
          { url: 'https://evil.example.net/c' },
          { url: 'http://api.example.com/d' },
          { url: '/e' },
          { url: 'https://api.example.com/f' },
          { url: 'https://api.example.com/g' },
          { url: 'https://api.example.com/h' },
        ],
      },
      'example.com'
    );
    expect(urls).toHaveLength(5);
    expect(urls.every((url) => url.startsWith('https://') && url.includes('example.com'))).toBe(true);
    expect(urls.some((url) => url.includes('evil.example.net'))).toBe(false);
    expect(urls.some((url) => url.startsWith('http://'))).toBe(false);
  });

  it('scores a healthy seller and names the BSC gap when BSC is missing', async () => {
    const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/.well-known/x402')) {
        return jsonResponse(200, {
          version: 2,
          resources: [{ url: 'https://api.example.com/paid' }],
        });
      }
      if (url.endsWith('/paid')) {
        const method = init?.method ?? 'GET';
        if (method === 'GET' || method === 'POST') {
          return jsonResponse(
            402,
            { error: 'payment required' },
            {
              'payment-required': paymentRequiredHeader(),
              'www-authenticate': 'Payment realm="tempo"',
              'access-control-allow-origin': '*',
              'access-control-expose-headers': 'PAYMENT-REQUIRED, WWW-Authenticate',
            }
          );
        }
      }
      if (url.includes('paidbybots-health-missing')) {
        return jsonResponse(404, { error: 'not found' });
      }
      if (
        url.endsWith('/.well-known/agent-card.json') ||
        url.endsWith('/mcp') ||
        url.endsWith('/llms.txt')
      ) {
        return jsonResponse(200, { ok: true });
      }
      return jsonResponse(404, { error: 'missing' });
    }) as unknown as typeof fetch;

    const healthy = await runSellerHealthReport('api.example.com', {
      fetchImpl,
      lookup: publicLookup,
      directory: { listed: true, verified: true, listingId: 'lst_1' },
      origin: 'https://paidbybots.com',
    });
    expect(healthy.ok).toBe(true);
    if (!healthy.ok) return;
    expect(healthy.report.score).toBeGreaterThanOrEqual(80);
    expect(healthy.report.checks.offersBsc).toBe(true);
    expect(healthy.report.checks.bscUsdcRecognized).toBe(true);
    expect(healthy.report.checks.anyV2Header).toBe(true);
    expect(publicHealthSummary(healthy.report).unlocked).toBe(false);
    expect(publicHealthSummary(healthy.report).badgeSnippet).toContain('/badge/api.example.com.svg');
    expect(fullHealthReport(healthy.report).fixes).toEqual(healthy.report.fixes);
    expect(healthy.report.badgeSnippet).toContain('/badge/api.example.com.svg');
    expect(healthy.report.badgeSnippet).toContain('/listing/lst_1');

    const noBscFetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/.well-known/x402')) {
        return jsonResponse(200, { version: 1, resources: [{ url: 'https://api.example.com/paid' }] });
      }
      if (url.endsWith('/paid')) {
        return jsonResponse(402, {
          accepts: [
            {
              network: 'eip155:8453',
              asset: 'USDC',
              amount: '10000',
              payTo: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb0',
            },
          ],
        });
      }
      return jsonResponse(404, { error: 'missing' });
    }) as unknown as typeof fetch;

    const missingBsc = await runSellerHealthReport('api.example.com', {
      fetchImpl: noBscFetch,
      lookup: publicLookup,
    });
    expect(missingBsc.ok).toBe(true);
    if (!missingBsc.ok) return;
    expect(missingBsc.report.fixes.some((fix) => fix.title === "Agents on BSC can't pay you")).toBe(true);
  });

  it('looks up listed and verified rows by hostname', async () => {
    const presence = await lookupDirectoryPresence(
      {
        listing: {
          findMany: async () => [
            { id: 'a', endpointUrl: 'https://api.example.com/paid', verified402: true },
            { id: 'b', endpointUrl: 'https://other.test/paid', verified402: true },
          ],
        },
      },
      'example.com'
    );
    expect(presence).toEqual({ listed: true, verified: true, listingId: 'a' });
  });
});

describe('health rate limit, leads, and badges', () => {
  it('limits after the hourly cap', () => {
    expect(healthRateDecision(9)).toBe('allow');
    expect(healthRateDecision(10)).toBe('limit');
  });

  it('requires consent and stores a lead', async () => {
    expect(validateSellerLead({ email: 'seller@example.com', domain: 'api.example.com', consent: false, score: 40 }).ok).toBe(false);
    const valid = validateSellerLead({
      email: 'Seller@Example.com',
      domain: 'api.example.com',
      consent: true,
      score: 140,
    });
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;
    expect(valid.value.email).toBe('seller@example.com');
    expect(valid.value.score).toBe(100);
    const created = await storeSellerLead(
      {
        sellerLead: {
          create: async ({ data }) => {
            expect(data.consent).toBe(true);
            return { id: 'lead_1' };
          },
        },
      },
      valid.value
    );
    expect(created.id).toBe('lead_1');
  });

  it('stores UTM fields from the unlock submission', async () => {
    const valid = validateSellerLead({
      email: 'seller@example.com',
      domain: 'api.example.com',
      consent: true,
      score: 40,
      utm_source: 'email',
      utm_medium: 'cold_email',
      utm_campaign: 'seller_audit',
      utm_content: 'day8_offer',
      sourcePage: '/health',
    });
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;
    expect(valid.value.utmSource).toBe('email');
    expect(valid.value.utmCampaign).toBe('seller_audit');
    expect(valid.value.sourcePage).toBe('/health');
    const created = await storeSellerLead(
      {
        sellerLead: {
          create: async ({ data }) => {
            expect(data.utmSource).toBe('email');
            expect(data.utmMedium).toBe('cold_email');
            expect(data.utmContent).toBe('day8_offer');
            expect(data.sourcePage).toBe('/health');
            return { id: 'lead_utm' };
          },
        },
      },
      valid.value
    );
    expect(created.id).toBe('lead_utm');
    expect(utmFromSearchParams(new URLSearchParams('utm_source=x&utm_campaign=health_report')).utmSource).toBe('x');
    expect(utmFromUnknown({ utmSource: '  paidbybots  ' }).utmSource).toBe('paidbybots');
    expect(captureUtmFromLocation('?utm_source=email', '/health').utmSource).toBe('email');
  });

  it('renders a listed-on badge and snippet', () => {
    expect(domainBadgeStatus(true, true)).toBe('verified');
    expect(listedOnBadgeSvg('verified')).toContain('Listed on PaidByBots');
    expect(listedOnBadgeSvg('verified')).toContain('Verified 402');
    expect(listedOnBadgeSvg('unlisted')).toContain('Not listed');
    const snippet = listingBadgeSnippet({
      listingId: 'lst_1',
      domain: 'api.example.com',
      origin: 'https://paidbybots.com',
    });
    expect(snippet).toContain('https://paidbybots.com/listing/lst_1');
    expect(snippet).toContain('https://paidbybots.com/badge/api.example.com.svg');
  });

  it('keeps a perfect checklist at 100', () => {
    const checks: HealthChecks = {
      wellKnownExists: true,
      wellKnownValidJson: true,
      wellKnownVersion: '2',
      resourcesSampled: 1,
      any402: true,
      anyV2Header: true,
      networks: ['eip155:8453', 'eip155:56'],
      offersBase: true,
      offersBsc: true,
      usdcRecognized: true,
      bscUsdcRecognized: true,
      mppTempo: true,
      corsStar: true,
      corsExposed: true,
      structuredJsonErrors: true,
      medianLatencyMs: 120,
      agentCard: true,
      mcp: true,
      llmsTxt: true,
      listed: true,
      verified: true,
    };
    expect(scoreHealthChecks(checks)).toBe(100);
    expect(buildHealthFixes(checks)).toEqual([]);
  });
});
