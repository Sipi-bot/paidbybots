export type DashboardListing = {
  id: string; endpointUrl: string; method: string; name: string | null; category: string | null;
  priceUsd: string | null; verified402: boolean; checkStatus: string | null; lastCheckedAt: Date | null;
  priceMatchesListing: boolean | null; hasLlmsTxt: boolean; hasWellKnownX402: boolean; hasOpenapi: boolean; claimed: boolean;
};
export type ProbeRow = { listingId: string; checkedAt: Date; status: string; verified402: boolean; priceUsd: string | null };
export type DiscoveryRow = { listingId: string; channel: string; count: number };
export function normalizeHost(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  try { return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname; } catch { return null; }
}
export function hostOf(url: string): string | null { try { return new URL(url).hostname.toLowerCase(); } catch { return null; } }
export function priceDrift(listing: DashboardListing, probes: ProbeRow[]): boolean {
  if (listing.priceMatchesListing === false) return true;
  const latest = [...probes].filter(p => p.priceUsd).sort((a,b)=>b.checkedAt.getTime()-a.checkedAt.getTime())[0];
  if (!latest || !listing.priceUsd) return false;
  return Number(latest.priceUsd) !== Number(listing.priceUsd);
}
export function buildDashboardRows(listings: DashboardListing[], probes: ProbeRow[], discovery: DiscoveryRow[], referralCounts: Map<string, number>) {
  return listings.map(listing => {
    const ownProbes = probes.filter(p => p.listingId === listing.id).sort((a,b)=>b.checkedAt.getTime()-a.checkedAt.getTime());
    const ownDiscovery = discovery.filter(d => d.listingId === listing.id);
    return {
      ...listing,
      discovery30d: ownDiscovery.reduce((s,d)=>s+d.count,0),
      discoveryByChannel: Object.fromEntries(ownDiscovery.map(d=>[d.channel,(ownDiscovery.filter(x=>x.channel===d.channel).reduce((s,x)=>s+x.count,0))])),
      referralHits30d: referralCounts.get(listing.id) ?? 0,
      probeHistory: ownProbes.slice(0,5),
      probeCount30d: ownProbes.length,
      priceDrift: priceDrift(listing, ownProbes),
      verifiedPaidCalls: 0,
      verifiedPaidCallsNote: "Zero until a settled transaction hash is recorded. No revenue is inferred.",
    };
  });
}
export async function recordDiscoveryImpressions(db: any, listingIds: string[], channel: string, now = new Date()) {
  const ids = [...new Set(listingIds)].slice(0, 100);
  if (!ids.length || !db.listingDiscoveryDaily?.upsert) return;
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  await Promise.all(ids.map(listingId => db.listingDiscoveryDaily.upsert({
    where: { listingId_day_channel: { listingId, day, channel } },
    create: { listingId, day, channel, count: 1 },
    update: { count: { increment: 1 } },
  }))).catch(() => undefined);
}
