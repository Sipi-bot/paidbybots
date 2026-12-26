import { dispatchMcp, mcpInfoPayload, rpcResponse } from '@/lib/mcp-jsonrpc';
import { mergeAttribution } from '@/lib/importers/persist';
import { planNohumansRestoration } from '@/lib/importers/restore-nohumans';
import { bazaarX402Version } from '@/lib/x402-version';
import { checkNotes, checkRateDecision, explainCheck } from '@/lib/check-report';
import { categorySlug, DIRECTORY_PAGE_SIZE, directoryPageCount, directorySearchQuery, pageNumber } from '@/lib/directory';
import { CATALOG_DEFAULT_LIMIT, CATALOG_MAX_LIMIT, catalogNextOffset, catalogOrderBy, catalogWindow } from '@/lib/catalog';
import { licencePlainLines, THIRD_PARTY_LICENCES } from '@/lib/third-party-licences';
import { verifiedBadgeSvg } from '@/lib/badge';
import { outboundTarget } from '@/lib/outbound';
import { tallyFunnel } from '@/lib/funnel';
import { directoryOrderBy } from '@/lib/ranking';

describe('mcp json-rpc', () => {
  const callTool = async () => ({ content: [{ type: 'text' as const, text: '{"ok":true}' }] });

  it('wraps initialize, ping, and tools/list in a JSON-RPC envelope', async () => {
    const init = rpcResponse(await dispatchMcp({ jsonrpc: '2.0', id: 1, method: 'initialize' }, callTool));
    expect(init.status).toBe(200);
    expect(init.body).toMatchObject({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-03-26' } });

    const ping = rpcResponse(await dispatchMcp({ jsonrpc: '2.0', id: 'p', method: 'ping' }, callTool));
    expect(ping.body).toMatchObject({ jsonrpc: '2.0', id: 'p', result: {} });

    const list = rpcResponse(await dispatchMcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, callTool));
    const tools = (list.body as { result: { tools: Array<{ name: string }> } }).result.tools.map((tool) => tool.name);
    expect(tools).toEqual(['search_services', 'get_service', 'call_service', 'check_before_pay', 'list_changes', 'seller_health_report']);
  });

  it('returns 202 and no body for notifications/initialized', async () => {
    const note = rpcResponse(
      await dispatchMcp({ jsonrpc: '2.0', method: 'notifications/initialized' }, callTool)
    );
    expect(note).toEqual({ status: 202, body: null });
  });

  it('returns method-not-found inside the envelope', async () => {
    const missing = rpcResponse(await dispatchMcp({ jsonrpc: '2.0', id: 9, method: 'nope' }, callTool));
    expect(missing.body).toMatchObject({ jsonrpc: '2.0', id: 9, error: { code: -32601 } });
  });

  it('wraps tools/call results', async () => {
    const called = rpcResponse(
      await dispatchMcp(
        { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ping' } },
        callTool
      )
    );
    expect(called.body).toMatchObject({ error: { code: -32602 } });
    const ok = rpcResponse(
      await dispatchMcp(
        { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'search_services', arguments: {} } },
        callTool
      )
    );
    expect(ok.body).toMatchObject({ result: { content: [{ type: 'text', text: '{"ok":true}' }] } });
  });

  it('describes the MCP endpoint for GET requests', () => {
    expect(mcpInfoPayload('https://paidbybots.com')).toMatchObject({
      name: 'paidbybots',
      method: 'POST',
      endpoint: 'https://paidbybots.com/mcp',
      docs: 'https://paidbybots.com/docs/mcp',
    });
    expect(mcpInfoPayload('https://paidbybots.com').tools).toContain('search_services');
    expect(mcpInfoPayload('https://paidbybots.com').description).not.toMatch(/—/);
  });
});

describe('import attribution', () => {
  it('keeps a CC BY source when a later catalog names the same URL', () => {
    const merged = mergeAttribution(
      { source: 'nohumans', sourceLicense: 'CC BY 4.0', sourceUrl: 'https://api.nohumans.directory/v1/listings/1', additionalSources: null },
      { source: 'x402_list', sourceLicense: 'CC BY 4.0', sourceUrl: 'https://x402list.com' }
    );
    expect(merged.source).toBe('nohumans');
    expect(merged.sourceLicense).toBe('CC BY 4.0');
    expect(merged.sourceUrl).toContain('nohumans');
    expect(merged.additionalSources).toBe('x402_list');
  });

  it('restores the single flipped nohumans row and only annotates when several overlap', () => {
    const one = planNohumansRestoration(
      [{ id: 'a', endpointUrl: 'https://api.example/data', source: 'x402_list', sourceLicense: 'CC BY 4.0', sourceUrl: 'https://x402list.com', additionalSources: null }],
      [{ endpointUrl: 'https://api.example/data', sourceUrl: 'https://api.nohumans.directory/v1/listings/a', sourceLicense: 'CC BY 4.0' }]
    );
    expect(one.restore[0]).toMatchObject({ source: 'nohumans', additionalSources: 'x402_list' });

    const many = planNohumansRestoration(
      [
        { id: 'a', endpointUrl: 'https://api.example/a', source: 'x402_list', sourceLicense: 'CC BY 4.0', sourceUrl: null, additionalSources: null },
        { id: 'b', endpointUrl: 'https://api.example/b', source: 'x402_list', sourceLicense: 'CC BY 4.0', sourceUrl: null, additionalSources: null },
      ],
      [
        { endpointUrl: 'https://api.example/a', sourceUrl: 'https://api.nohumans.directory/v1/listings/a', sourceLicense: 'CC BY 4.0' },
        { endpointUrl: 'https://api.example/b', sourceUrl: 'https://api.nohumans.directory/v1/listings/b', sourceLicense: 'CC BY 4.0' },
      ]
    );
    expect(many.restore).toHaveLength(0);
    expect(many.annotate.map((row) => row.additionalSources)).toEqual(['nohumans', 'nohumans']);
  });
});

describe('check and directory helpers', () => {
  it('explains the common 402 failures and limits checks', () => {
    expect(explainCheck({ failureClass: 'deployment_disabled', message: '', status: 'invalid' })).toContain('DEPLOYMENT_DISABLED');
    expect(explainCheck({ failureClass: 'solana_only', message: '', status: 'solana' })).toContain('Solana');
    expect(explainCheck({ failureClass: 'incomplete_v1', message: '', status: 'invalid' })).toContain('integer amount');
    expect(explainCheck({ failureClass: null, postOnly: true, message: 'Valid', status: 'valid' })).toContain('POST');
    expect(checkNotes({ failureClass: null, postOnly: false, message: 'Valid', status: 'valid' })).toEqual([]);
    expect(checkRateDecision(30)).toBe('limit');
    expect(checkRateDecision(29)).toBe('allow');
  });

  it('paginates 24 per page and sorts operator-owned listings first', () => {
    expect(DIRECTORY_PAGE_SIZE).toBe(24);
    expect(directoryOrderBy(false)[0]).toEqual({ operatorType: 'asc' });
    expect(JSON.stringify(directoryOrderBy(false))).toContain('endpointUrl');
    expect(categorySlug('Weather APIs')).toBe('weather-apis');
    expect(directoryPageCount(90_000)).toBe(3750);
    expect(pageNumber('3750')).toBe(3750);
    expect(directoryPageCount(90_000) * DIRECTORY_PAGE_SIZE).toBeGreaterThanOrEqual(90_000);
    expect(directorySearchQuery({ search: 'sanctions' })).toBe('sanctions');
    expect(directorySearchQuery({ q: 'example.com' })).toBe('example.com');
    expect(directorySearchQuery({ search: 'keep', q: 'alias' })).toBe('keep');
    expect(directorySearchQuery({ search: '  ', q: 'fallback' })).toBe('fallback');
  });

  it('pages the catalog without a 3000 row ceiling', () => {
    expect(catalogOrderBy()[0]).toEqual({ operatorType: 'asc' });
    expect(catalogOrderBy()[1]).toEqual({ submittedAt: 'desc' });
    expect(catalogWindow(new URLSearchParams())).toEqual({ limit: CATALOG_DEFAULT_LIMIT, offset: 0 });
    expect(catalogWindow(new URLSearchParams('limit=99999&offset=4000')).limit).toBe(CATALOG_MAX_LIMIT);
    expect(catalogWindow(new URLSearchParams('cursor=2000')).offset).toBe(2000);
    expect(catalogNextOffset(0, CATALOG_DEFAULT_LIMIT, 90_000)).toBe(CATALOG_DEFAULT_LIMIT);
    expect(catalogNextOffset(88000, CATALOG_DEFAULT_LIMIT, 90_000)).toBe(89000);
    expect(catalogNextOffset(89000, CATALOG_DEFAULT_LIMIT, 90_000)).toBeNull();
    expect(CATALOG_MAX_LIMIT * 2000).toBeLessThan(4.5 * 1024 * 1024);
    expect(THIRD_PARTY_LICENCES.map((licence) => licence.importSource).filter(Boolean)).toEqual([
      'open402',
      'allagents',
      'pay_skills',
    ]);
    const lines = licencePlainLines().join('\n');
    expect(lines).toContain('Copyright (c) 2026 Arcede');
    expect(lines).toContain('Source: ALLAGENTS, allagents.app');
    expect(lines).toContain('Solana Foundation');
    expect(lines).toContain('CC0 1.0');
    expect(lines).toContain('https://opensource.org/licenses/MIT');
  });

  it('uses an integer bazaar version and a dated badge', () => {
    expect(bazaarX402Version('v2')).toBe(2);
    expect(bazaarX402Version('1.0')).toBe(1);
    expect(bazaarX402Version(null)).toBe(1);
    const svg = verifiedBadgeSvg('2026-12-10');
    expect(svg).toContain('Live 402 verified');
    expect(svg).toContain('2026-12-10');
    expect(verifiedBadgeSvg('nope')).toBeNull();
  });

  it('counts funnel events without storing an address', () => {
    expect(tallyFunnel(['check_run', 'claim_start', 'claim_complete', 'outbound_click', 'other'])).toEqual({
      check_run: 1,
      claim_start: 1,
      claim_complete: 1,
      outbound_click: 1,
    });
    expect(outboundTarget({ endpointUrl: 'https://api.example/x', sourceUrl: null, sellerWebsite: 'https://example.com' }, 'website')).toBe('https://example.com');
  });
});
