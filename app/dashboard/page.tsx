import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { prisma } from '@/lib/db';
import { buildDashboardRows, hostOf, normalizeHost } from '@/lib/dashboard-stats';

export const instant = false;
export const metadata: Metadata = { title: 'Seller dashboard', description: 'Claimed seller per-listing discovery counts, probe history and price drift. No invented call or revenue stats.', alternates: { canonical: '/dashboard' } };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ host?: string; page?: string }> }) {
  const params = await searchParams;
  const host = normalizeHost(params.host ?? '');
  const page = Math.max(1, parseInt(params.page ?? '1') || 1);
  const pageSize = 500;
  let rows: ReturnType<typeof buildDashboardRows> = [];
  let claimedCount = 0;
  let verifiedCount = 0;
  if (host) {
    const all = await prisma.listing.findMany({ where: { claimed: true, endpointUrl: { contains: host } }, take: 5000, orderBy: { endpointUrl: 'asc' } });
    const ownAll = all.filter(l => hostOf(l.endpointUrl) === host);
    claimedCount = ownAll.length;
    verifiedCount = ownAll.filter(l => l.verified402).length;
    const own = ownAll.slice((page - 1) * pageSize, page * pageSize);
    if (own.length) {
      const since = new Date(Date.now() - 30*24*60*60*1000);
      const ids = own.map(l=>l.id);
      const [probes, discovery, referrals] = await Promise.all([
        prisma.listingProbeHistory.findMany({ where: { listingId: { in: ids }, checkedAt: { gte: since } }, orderBy: { checkedAt: 'desc' }, take: 2000 }),
        prisma.listingDiscoveryDaily.findMany({ where: { listingId: { in: ids }, day: { gte: since } } }),
        prisma.referralHit.groupBy({ by: ['listingId'], where: { listingId: { in: ids }, createdAt: { gte: since } }, _count: { _all: true } }),
      ]);
      rows = buildDashboardRows(own as any, probes as any, discovery as any, new Map(referrals.map(r=>[r.listingId, r._count._all])));
    }
  }
  const totals = rows.reduce((a,r)=>({discovery:a.discovery+r.discovery30d, referrals:a.referrals+r.referralHits30d, drift:a.drift+(r.priceDrift?1:0), verified:a.verified+(r.verified402?1:0)}), {discovery:0,referrals:0,drift:0,verified:0});
  return <div>
    <PageHeader title="Seller dashboard" lede="Free for claimed listings. Discovery counts, probe history and price drift from recorded data only. Paid calls stay zero until a settled transaction hash is recorded." />
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-8">
      <form className="rounded-card border border-line bg-surface p-6 shadow-card" method="get">
        <label className="text-sm font-medium text-ink" htmlFor="host">Claimed host</label>
        <div className="mt-2 flex flex-wrap gap-3">
          <input id="host" name="host" defaultValue={host ?? ''} placeholder="api.example.com" className="min-w-64 rounded-full border border-line px-4 py-2 text-ink" />
          <button className="rounded-full bg-warm px-4 py-2 font-medium text-warm-ink" type="submit">View stats</button>
          <Link href="/claim" className="rounded-full border border-line px-4 py-2 text-ink">Claim free</Link>
        </div>
        <p className="mt-3 text-sm text-muted">One claimed host shows all its claimed listings. Discovery counting starts when this dashboard ships, so early counts are a floor, not buyer traffic history. Probe history also starts at ship date and is never backfilled.</p>
      </form>
      {host && claimedCount === 0 && <article className="rounded-card border border-line bg-surface p-6 shadow-card"><h2 className="text-xl font-semibold text-ink">No claimed listings for {host}</h2><p className="mt-2 text-sm text-muted">Claiming is free and unlocks this dashboard for that host. Unclaimed listings do not get per-listing stats here.</p><p className="mt-4"><Link href="/claim" className="rounded-full bg-warm px-4 py-2 font-medium text-warm-ink">Claim this host</Link></p></article>}
      {rows.length > 0 && <>
        <section className="grid gap-4 sm:grid-cols-4">
          {[['Claimed listings', claimedCount],['Verified 402', verifiedCount],['Discovery impressions 30d (this page)', totals.discovery],['Price drift flags', totals.drift]].map(([label,value])=><article key={label} className="rounded-card border border-line bg-surface p-5 shadow-card"><p className="text-sm text-muted">{label}</p><p className="mt-1 text-3xl font-semibold text-ink">{value}</p></article>)}
        </section>
        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Watch upsell: verified paid calls, not guesses</h2>
          <p className="mt-2 text-sm text-muted">Free dashboard shows discovery, probes and drift. Seller Paid Call Watch at $29/month adds verified external paid call alerts with transaction hash, failing probe alerts and a weekly summary even at zero.</p>
          <p className="mt-4"><Link href="/pricing" className="rounded-full bg-warm px-4 py-2 font-medium text-warm-ink">Start Watch $29/month</Link></p>
        </article>
        <p className="text-sm text-muted">Showing {rows.length} of {claimedCount} claimed listings, page {page} of {Math.max(1, Math.ceil(claimedCount / pageSize))}. {page > 1 && <Link className="underline" href={`/dashboard?host=${host}&page=${page - 1}`}>Previous</Link>} {claimedCount > page * pageSize && <Link className="underline" href={`/dashboard?host=${host}&page=${page + 1}`}>Next</Link>}</p>
        <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
          <table className="min-w-full text-left text-sm">
            <thead><tr className="border-b border-line text-muted"><th className="p-3">Listing</th><th className="p-3">Discovery 30d</th><th className="p-3">Referral hits</th><th className="p-3">Probe history</th><th className="p-3">Price</th><th className="p-3">Verified paid calls</th></tr></thead>
            <tbody>{rows.map(r=><tr key={r.id} className="border-b border-line align-top">
              <td className="p-3"><Link href={`/listing/${r.id}`} className="font-medium text-ink hover:underline">{r.name ?? r.endpointUrl}</Link><div className="text-muted">{r.method} {r.endpointUrl}</div><div className="text-muted">{r.verified402 ? 'Verified 402' : r.checkStatus ?? 'Not verified'} · llms {r.hasLlmsTxt?'yes':'no'} · x402.json {r.hasWellKnownX402?'yes':'no'} · OpenAPI {r.hasOpenapi?'yes':'no'}</div></td>
              <td className="p-3 text-ink">{r.discovery30d}</td><td className="p-3 text-ink">{r.referralHits30d}</td>
              <td className="p-3 text-muted">{r.probeCount30d} recorded{r.probeHistory.map((p,i)=><div key={i}>{p.checkedAt.toISOString().slice(0,10)} {p.status}{p.priceUsd?` $${p.priceUsd}`:''}</div>)}{r.lastCheckedAt && <div>Last checked {r.lastCheckedAt.toISOString().slice(0,10)}</div>}</td>
              <td className="p-3 text-ink">{r.priceUsd?`$${r.priceUsd}`:'Unknown'}{r.priceDrift && <div className="font-medium">Price drift flag</div>}</td>
              <td className="p-3 text-muted">0<div>{r.verifiedPaidCallsNote}</div></td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </main>
  </div>;
}
