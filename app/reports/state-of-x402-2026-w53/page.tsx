import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { siteOrigin } from '@/lib/discovery-docs';
import report from '@/data/reports/state-of-x402-2026-w53.json';

export const metadata: Metadata = {
  title: 'State of x402, week 53 of 2026',
  description:
    'Weekly PaidByBots report: how many listed x402 endpoints answer a valid 402, why others fail, wallet problems, prices, networks and categories.',
  alternates: { canonical: '/reports/state-of-x402-2026-w53' },
  openGraph: {
    title: 'State of x402, week 53 of 2026',
    description:
      'PaidByBots probe data on listed x402 endpoints: verified, broken, wallet problems, prices, networks and categories.',
    url: `${siteOrigin()}/reports/state-of-x402-2026-w53`,
  },
};

function n(value: number): string {
  return value.toLocaleString('en-US');
}

function pct(part: number, whole: number): string {
  if (!whole) return '0%';
  return `${((100 * part) / whole).toFixed(1)}%`;
}

function usd(value: number): string {
  return `$${value.toFixed(3).replace(/0$/, '')}`;
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[28rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-line text-left text-muted">
            {head.map((h) => (
              <th key={h} className="py-2 pr-4 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-line">
              {row.map((cell, j) => (
                <td key={j} className="py-2 pr-4 text-ink">
                  {typeof cell === 'number' ? n(cell) : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function StateOfX402Week53() {
  const t = report.totals;
  const w = report.wallet;
  const p = report.price;
  const m = report.market;
  const d = report.discovery;
  const base = report.networks.find((row) => row.network.startsWith('Base'))?.n ?? 0;
  const v2 = report.versions.find((row) => row.ver === 'x402 v2')?.n ?? 0;
  const other = t.listings - t.verified402 - t.broken;

  return (
    <div>
      <PageHeader
        title={report.title}
        lede={`What PaidByBots saw when it probed ${n(t.listings)} listed endpoints without paying. Snapshot ${report.snapshotAthens}.`}
      />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Three numbers</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted">
            <li>
              <strong className="text-ink">{n(t.verified402)}</strong> of {n(t.listings)} listed rows ({pct(t.verified402, t.listings)}) are verified: the endpoint answered with a valid x402 payment challenge.
            </li>
            <li>
              <strong className="text-ink">{n(t.broken)}</strong> ({pct(t.broken, t.listings)}) failed the last probe: {n(t.invalid)} answered without a usable 402 and {n(t.error)} could not be reached.
            </li>
            <li>
              The median price of a verified listing is <strong className="text-ink">{usd(p.median)}</strong> per call, and {n(p.le0005)} of {n(p.priced)} priced verified listings ({pct(p.le0005, p.priced)}) ask $0.005 or less.
            </li>
          </ul>
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Healthy, broken, or neither</h2>
          <p className="mt-2 text-sm text-muted">
            Each row is one endpoint URL. The status is the result of the latest unpaid probe stored by PaidByBots. {n(t.checked48h)} rows were checked in the 48 hours before the snapshot; the latest check was {t.latestCheckUtc}.
          </p>
          <Table
            head={['Group', 'Rows', 'Share']}
            rows={[
              ['Verified 402 (healthy)', t.verified402, pct(t.verified402, t.listings)],
              ['Broken: invalid response or unreachable', t.broken, pct(t.broken, t.listings)],
              ['Solana-only payment terms', t.solanaOnly, pct(t.solanaOnly, t.listings)],
              ['Valid 402, held back from the public list by a per-run cap', t.validHeldBack, pct(t.validHeldBack, t.listings)],
              ['Testnet terms', t.testnet, pct(t.testnet, t.listings)],
              ['Service base URL, not a paid resource', t.serviceLevel, pct(t.serviceLevel, t.listings)],
              ['Free API or MCP listings', t.freeListings, pct(t.freeListings, t.listings)],
            ]}
          />
          <p className="mt-3 text-sm text-muted">
            The rows that are neither verified nor broken add up to {n(other)}. Solana-only and testnet endpoints can be working; they are kept out of the main directory by its listing rules.
          </p>
          <h3 className="mt-5 font-semibold text-ink">Why the broken ones failed</h3>
          <Table
            head={['Last probe result', 'Rows', 'Share of broken']}
            rows={report.brokenReasons.map((r) => [r.reason, r.n, pct(r.n, t.broken)])}
          />
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Wallet problems</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted">
            <li>
              <strong className="text-ink">{n(w.invalidPayToFormat)}</strong> endpoints were rejected because the payTo address in their x402 terms has an invalid format.
            </li>
            <li>
              <strong className="text-ink">{n(w.zeroAddressVerified)}</strong> verified listings name the zero address (0x000…000) as payTo. A payment to the zero address cannot be received by the seller.
            </li>
            <li>
              The {n(t.verified402)} verified listings point to <strong className="text-ink">{n(w.distinctPayToVerified)}</strong> distinct payTo wallets.
            </li>
            <li>
              {n(w.verifiedPayToNotStored)} verified listings have no payTo stored in the directory, almost all on one host. A live unpaid request to a sample from that host did return a payTo, so this is a gap in our stored data, not a seller wallet fault.
            </li>
          </ul>
          <p className="mt-3 text-sm text-muted">
            Facilitator configuration is not stored per listing, so this report does not count facilitator misconfigurations.
          </p>
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Prices</h2>
          <p className="mt-2 text-sm text-muted">
            Verified listings with a recorded price: {n(p.priced)}. Quartiles: {usd(p.p25)}, {usd(p.median)} (median), {usd(p.p75)}. The 90th percentile is {usd(p.p90)}. {n(p.le001)} ({pct(p.le001, p.priced)}) ask $0.01 or less. {n(p.gt100)} prices are above $100 and look like unit mistakes; {n(p.zero)} are $0.
          </p>
          <Table
            head={['Price per call', 'Verified listings']}
            rows={report.priceBuckets.map((b) => [b.bucket, b.n])}
          />
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Networks, versions and schemes</h2>
          <p className="mt-2 text-sm text-muted">
            {n(base)} of {n(t.verified402)} verified listings ({pct(base, t.verified402)}) settle on Base. {n(v2)} ({pct(v2, t.verified402)}) speak x402 v2.
          </p>
          <Table head={['Network', 'Verified listings']} rows={report.networks.map((r) => [r.network, r.n])} />
          <Table head={['x402 version', 'Verified listings']} rows={report.versions.map((r) => [r.ver, r.n])} />
          <Table head={['Payment scheme', 'Verified listings']} rows={report.schemes.map((r) => [r.scheme, r.n])} />
          <Table head={['Method that answered', 'Verified listings']} rows={report.methods.map((r) => [r.method, r.n])} />
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Top categories</h2>
          <p className="mt-2 text-sm text-muted">
            {n(report.categories[0]?.n ?? 0)} rows have no category. Among categorised rows, crypto data, LLM compute and web data are the largest groups. The mcp category stands out: {n(report.categories.find((c) => c.cat === 'mcp')?.broken ?? 0)} of {n(report.categories.find((c) => c.cat === 'mcp')?.n ?? 0)} rows there failed the probe.
          </p>
          <Table
            head={['Category', 'Rows', 'Verified', 'Broken']}
            rows={report.categories.map((c) => [c.cat, c.n, c.verified, c.broken])}
          />
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Discovery files</h2>
          <p className="mt-2 text-sm text-muted">
            Of {n(d.verified)} verified listings, {n(d.wellknown)} have a /.well-known/x402 file, {n(d.openapi)} have openapi.json and {n(d.llms)} have llms.txt. {n(d.noDiscovery)} ({pct(d.noDiscovery, d.verified)}) have none of the three. {n(d.claimed)} verified listings are claimed by their seller. The directory covers {n(t.hostsAll)} hosts, {n(t.hostsVerified)} of them with at least one verified listing.
          </p>
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Market context</h2>
          <p className="mt-2 text-sm text-muted">
            Settled&apos;s{' '}
            <a href={m.url} className="text-warm hover:underline" rel="noopener noreferrer">
              {m.name}
            </a>{' '}
            counted {n(m.liveEndpoints)} live x402 endpoints out of {n(m.trackedEndpoints)} tracked. It measured ${n(m.bazaarPaidUsd)} in x402 payments to {n(m.earningSellers)} seller wallets from {n(m.payers)} payers ({n(m.bazaarPayouts)} payments, 21 to 27 December, UTC days), down {Math.abs(m.wowPct)}% from ${n(m.priorWeekUsd)} the week before. That is about ${(m.bazaarPaidUsd / m.earningSellers).toFixed(2)} per earning seller for the week. PaidByBots does not measure payments; our numbers above describe whether listed endpoints answer correctly.
          </p>
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Method</h2>
          <p className="mt-2 text-sm text-muted">
            Source: {report.source}, taken {report.snapshotUtc}. PaidByBots sends unpaid requests and reads the 402 response. It does not pay endpoints, so a verified 402 means the payment challenge is well formed, not that a payment succeeded. Probe history holds {n(t.probeHistory)} probe records for {n(t.probeListings)} listings since 27 December. Access logs ({n(t.accessLog)} requests to PaidByBots itself) are not used here. Counts change as probes run.
          </p>
        </article>

        <article className="rounded-card border border-line bg-surface p-6 shadow-card">
          <h2 className="text-xl font-semibold text-ink">Check your own endpoint</h2>
          <p className="mt-2 text-sm text-muted">
            Run the free unpaid{' '}
            <Link href="/check" className="text-warm hover:underline">
              402 check
            </Link>{' '}
            to see what your endpoint returns. Listing on PaidByBots is{' '}
            <Link href="/submit" className="text-warm hover:underline">
              free
            </Link>
            .
          </p>
          <p className="mt-3 text-sm text-muted">
            If you want your listing shown first in your category with a Sponsored label for 30 days (up to 2 per category),{' '}
            <Link href="/boost" className="text-warm hover:underline">
              Launch Boost costs $49
            </Link>
            , one time. It is a separate choice from the free listing.
          </p>
          <p className="mt-4 flex flex-wrap gap-3">
            <Link href="/check" className="inline-flex rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink">
              Check an endpoint free
            </Link>
            <Link href="/submit" className="inline-flex rounded-full border border-line px-4 py-2 text-sm font-medium text-ink">
              List for free
            </Link>
          </p>
        </article>
      </main>
    </div>
  );
}
