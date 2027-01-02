import {
  COMPACT_DESCRIPTION_CHARS,
  MANIFEST_LIMIT_BYTES,
  compactWellKnownManifest,
  fullWellKnownManifest,
  manifestBytes,
  type WellKnownResource,
} from '@/lib/well-known-manifest';
import { openApiDocument } from '@/lib/discovery-docs';
import {
  FAST_TRACK_AMOUNT,
  FAST_TRACK_PAY_TO,
  FAST_TRACK_PRICE_USD,
} from '@/lib/fast-track';

const OPERATOR_PAY_TO = '0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2';
const RETIRED = '0x' + 'e30f';

// 1100 catalog-sized entries with long descriptions, like the live manifest (~680 KB).
function fixture(n = 1100): WellKnownResource[] {
  const rows: WellKnownResource[] = [];
  for (let i = 0; i < n; i++) {
    rows.push({
      url: `https://sipiteno.com/api/x402/tool-${i}`,
      method: i % 5 === 0 ? 'POST' : 'GET',
      price: '0.005',
      asset: 'USDC',
      network: 'eip155:8453',
      payTo: OPERATOR_PAY_TO.toLowerCase(),
      description: `tool-${i}: deterministic check for agents before they act. `.repeat(8) + 'Params: a= (required), b=. $0.005 on Base.',
    });
  }
  rows.push({
    url: 'https://paidbybots.com/api/submit/fast-track',
    method: 'POST',
    price: FAST_TRACK_PRICE_USD,
    asset: 'USDC',
    network: 'eip155:8453',
    payTo: FAST_TRACK_PAY_TO,
    description: 'Paid fast-track gets an immediate probe, an immediate listing if it passes, and the full /check diagnosis report saved on the listing.',
  });
  return rows;
}

function checkCompact(full: ReturnType<typeof fullWellKnownManifest>, compact: ReturnType<typeof compactWellKnownManifest>) {
  const errors: string[] = [];
  const bytes = manifestBytes(compact);
  if (!(bytes < MANIFEST_LIMIT_BYTES)) errors.push(`compact manifest is ${bytes} bytes`);
  if (compact.version !== full.version) errors.push('version changed');
  if (JSON.stringify(compact.attribution) !== JSON.stringify(full.attribution)) errors.push('attribution changed');
  if (compact.resources.length !== full.resources.length) errors.push('resource count changed');
  full.resources.forEach((f, i) => {
    const c = compact.resources[i];
    if (!c) { errors.push(`missing entry ${i}`); return; }
    for (const k of ['url', 'method', 'price', 'asset', 'network', 'payTo'] as const) {
      if (c[k] !== f[k]) errors.push(`entry ${i} ${k} changed`);
    }
    if (!f.description.startsWith(c.description.replace(/\u2026$/, '').trimEnd())) errors.push(`entry ${i} description is not a prefix of the full one`);
  });
  return errors;
}

describe('Agent402 manifest size guard', () => {
  it('compacts a catalog-sized manifest under 512 KB and keeps every entry consistent', () => {
    const rows = fixture();
    const full = fullWellKnownManifest(rows);
    expect(manifestBytes(full)).toBeGreaterThan(MANIFEST_LIMIT_BYTES);
    const compact = compactWellKnownManifest(rows);
    expect(checkCompact(full, compact)).toEqual([]);
    expect(compact.full_manifest).toBe('https://paidbybots.com/.well-known/x402.json');
    expect(JSON.parse(JSON.stringify(compact))).toEqual(compact);
    const ft = compact.resources.find(r => r.url === 'https://paidbybots.com/api/submit/fast-track');
    expect(ft?.price).toBe(FAST_TRACK_PRICE_USD);
    expect(ft?.payTo).toBe(OPERATOR_PAY_TO);
  });

  it('shortens descriptions to at most the compact length', () => {
    const compact = compactWellKnownManifest(fixture(50));
    for (const r of compact.resources) expect(r.description.length).toBeLessThanOrEqual(COMPACT_DESCRIPTION_CHARS);
  });

  it('detects a dropped, altered or oversized manifest', () => {
    const rows = fixture();
    const full = fullWellKnownManifest(rows);
    const compact = compactWellKnownManifest(rows);
    const dropped = { ...compact, resources: compact.resources.slice(1) };
    expect(checkCompact(full, dropped).length).toBeGreaterThan(0);
    const altered = JSON.parse(JSON.stringify(compact));
    altered.resources[3].price = '9.99';
    expect(checkCompact(full, altered).length).toBeGreaterThan(0);
    expect(checkCompact(full, full as typeof compact).some(e => e.includes('bytes'))).toBe(true);
  });

  it('serves no retired wallet', () => {
    const compact = compactWellKnownManifest(fixture(20));
    expect(JSON.stringify(compact).toLowerCase()).not.toContain(RETIRED);
    expect(JSON.stringify(openApiDocument()).toLowerCase()).not.toContain(RETIRED);
  });
});

describe('PaidByBots OpenAPI payment annotations', () => {
  const doc = openApiDocument() as { paths: Record<string, Record<string, { 'x-payment-info'?: Record<string, unknown> }>> };

  it('annotates the paid fast-track route with its real x402 price and payTo', () => {
    const op = doc.paths['/api/submit/fast-track']?.post;
    expect(op).toBeDefined();
    expect(op['x-payment-info']).toMatchObject({
      required: true,
      price: FAST_TRACK_PRICE_USD,
      amount: FAST_TRACK_AMOUNT,
      payTo: OPERATOR_PAY_TO,
    });
  });

  it('keeps the free discovery routes free (no invented price)', () => {
    for (const p of ['/attribution-spec', '/discovery/resources', '/discovery/search', '/mcp', '/api/health-report', '/api/catalog']) {
      const ops = doc.paths[p];
      expect(ops).toBeDefined();
      for (const op of Object.values(ops)) {
        expect(op['x-payment-info']).toMatchObject({ required: false, price: '0' });
      }
    }
    const paid = Object.entries(doc.paths).flatMap(([p, ops]) =>
      Object.entries(ops).filter(([, op]) => op['x-payment-info']?.required === true).map(([m]) => `${m} ${p}`));
    expect(paid).toEqual(['post /api/submit/fast-track']);
  });
});
