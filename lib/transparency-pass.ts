/**
 * Price Transparency probe pass. Unpaid GET/POST probes only, never settles.
 * Shared by scripts/probe-transparency.ts and the token-gated /api/transparency-pass.
 */
import { probeX402Endpoint, isTestnetNetwork } from '@/lib/x402-probe';
import { compareDeclaredVsLive, formatMismatchFields, type TransparencyTerms } from '@/lib/price-transparency';
import { publicListingWhere } from '@/lib/listing-kind';

export type TransparencyDb = {
  listing: {
    findMany: (args: Record<string, unknown>) => Promise<Array<Record<string, any>>>;
    update: (args: Record<string, unknown>) => Promise<unknown>;
  };
};

export type MismatchRow = {
  url: string;
  fields: string;
  declaredPriceUsd: string | null;
  livePriceUsd: string | null;
  liveNetwork: string | null;
  payToChanged: boolean;
  sellerContact: string | null;
  sellerWebsite: string | null;
};

export async function runTransparencyPass(
  db: TransparencyDb,
  options: { batch?: number; concurrency?: number } = {}
): Promise<{ probed: number; match: number; mismatch: number; noLive402: number; mismatches: MismatchRow[] }> {
  const batch = Math.min(Math.max(options.batch ?? 400, 1), 1000);
  const concurrency = Math.min(Math.max(options.concurrency ?? 8, 1), 12);
  const rows = (await db.listing.findMany({
    // Oldest first so rows compared before a compare fix are recomputed first.
    where: { ...publicListingWhere(), verified402: true },
    orderBy: { lastCheckedAt: 'asc' },
    take: batch,
    select: {
      id: true,
      endpointUrl: true,
      priceUsd: true,
      asset: true,
      network: true,
      payTo: true,
      declaredPriceUsd: true,
      declaredAsset: true,
      declaredNetwork: true,
      declaredPayTo: true,
      listingKind: true,
      sellerContact: true,
      sellerWebsite: true,
    },
  })) as Array<Record<string, any>>;

  let index = 0;
  let match = 0;
  let mismatch = 0;
  let noLive402 = 0;
  const mismatches: MismatchRow[] = [];

  async function worker() {
    while (index < rows.length) {
      const row = rows[index];
      index += 1;
      try {
        const probe = await probeX402Endpoint(row.endpointUrl, { listingKind: row.listingKind });
        const terms = probe.success ? probe.paymentRequirements : undefined;
        const mainnet = terms ? !isTestnetNetwork(terms.network) : false;
        if (!mainnet || !terms) {
          noLive402 += 1;
          continue;
        }
        const declared: TransparencyTerms = {
          priceUsd: row.declaredPriceUsd ?? row.priceUsd ?? null,
          asset: row.declaredAsset ?? row.asset ?? null,
          network: row.declaredNetwork ?? row.network ?? null,
          payTo: row.declaredPayTo ?? row.payTo ?? null,
        };
        const result = compareDeclaredVsLive(declared, terms);
        await db.listing.update({
          where: { id: row.id },
          data: {
            lastCheckedAt: new Date(),
            declaredPriceUsd: declared.priceUsd,
            declaredAsset: declared.asset,
            declaredNetwork: declared.network,
            declaredPayTo: declared.payTo,
            priceMatchesListing: result.status === 'match' ? true : result.status === 'mismatch' ? false : null,
            priceMismatchFields: formatMismatchFields(result.mismatches),
          },
        });
        if (result.status === 'match') {
          match += 1;
        } else if (result.status === 'mismatch') {
          mismatch += 1;
          mismatches.push({
            url: row.endpointUrl,
            fields: result.mismatches.join(','),
            declaredPriceUsd: result.declaredPriceUsd,
            livePriceUsd: result.livePriceUsd,
            liveNetwork: terms.network,
            payToChanged: result.mismatches.includes('payTo'),
            sellerContact: row.sellerContact ?? null,
            sellerWebsite: row.sellerWebsite ?? null,
          });
        }
      } catch {
        noLive402 += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(rows.length, 1)) }, () => worker()));
  return { probed: rows.length, match, mismatch, noLive402, mismatches };
}
