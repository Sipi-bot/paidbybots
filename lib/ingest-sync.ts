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
  // 1 first-party + 3 files per seller origin + 1 index page, with headroom.
  const budget = new RequestBudget(56, 150);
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
