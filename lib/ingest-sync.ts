import { import402IndexPage, importOriginFiles, type FetchLike, type SaveRow } from '@/lib/importers/fetch';
import { RequestBudget, type ImportReport } from '@/lib/importers/types';

export const FIRST_PARTY_ORIGINS = ['https://sipiteno.com'];

/** Seller origins whose own manifest/OpenAPI is the record source. */
export const SELLER_ORIGINS = [
  'https://agents.datenschaz.de',
  'https://baseguard.xyz',
  'https://apexfaucet.xyz',
  'https://ioconnex.dev',
  'https://gptenv-x402-catalog.defcronyke.workers.dev',
  'https://invoice-proration-check.pages.dev',
  'https://manteclaw-x402.fly.dev',
  'https://true402.dev',
  'https://spec72.dev',
  'https://api.speechischeap.com',
  'https://arcanumfleet.com',
  'https://www.gero.uz',
  'https://api.clobradar.com',
  // Warm sellers with live-checked discovery files on 2026-12-28. Exact files
  // keep the hourly run inside its request and time budget.
  ['https://api.macaroonnetwork.com/openapi.json', 'https://api.macaroonnetwork.com/.well-known/x402'],
  ['https://krdata-api.krdata.workers.dev/openapi.json', 'https://krdata-api.krdata.workers.dev/.well-known/x402.json'],
  ['https://krdata-dart-api.krdata.workers.dev/openapi.json', 'https://krdata-dart-api.krdata.workers.dev/.well-known/x402.json'],
  ['https://convert.ioconnex.dev/.well-known/x402.json'],
  ['https://prices.ioconnex.dev/.well-known/x402.json'],
  ['https://search.ioconnex.dev/.well-known/x402.json'],
  ['https://trust.ioconnex.dev/.well-known/x402.json'],
];

export function rotationOffset(now = new Date(), pageSize = 200, total = 75010): number {
  const start = Date.UTC(now.getUTCFullYear(), 0, 0);
  const day = Math.floor((now.getTime() - start) / 86400000);
  const slot = day * 4 + Math.floor(now.getUTCHours() / 6);
  return (slot * pageSize) % total;
}

export async function runIngestSync(options: {
  fetchImpl: FetchLike;
  save: SaveRow;
  now?: Date;
}): Promise<{ sipiteno: ImportReport; sellers: ImportReport; index402: ImportReport; offset: number }> {
  // First-party llms + compact and full manifests, standard seller scans, exact warm-seller
  // files, llms.txt per origin, and one 402 Index page, with headroom.
  const budget = new RequestBudget(77, 50);
  const sipiteno = await importOriginFiles({
    origins: FIRST_PARTY_ORIGINS,
    firstPartyOrigins: FIRST_PARTY_ORIGINS,
    fetchImpl: options.fetchImpl,
    budget,
    save: options.save,
  });
  const sellers = await importOriginFiles({
    origins: SELLER_ORIGINS,
    fetchImpl: options.fetchImpl,
    budget,
    save: options.save,
  });
  const offset = rotationOffset(options.now);
  const index402 = await import402IndexPage({
    fetchImpl: options.fetchImpl,
    budget,
    save: options.save,
    offset,
    limit: 200,
  });
  return { sipiteno, sellers, index402, offset };
}
