import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { prisma } from '@/lib/db';
import { getPublicStats, type StatsDb } from '@/lib/stats';

export const instant = false;

export const metadata: Metadata = {
  title: 'Conflict of interest',
  description: 'Live first-party and verified counts, and how operator-owned endpoints are ordered and marked.',
  alternates: { canonical: '/conflict-of-interest' },
};

export default async function ConflictOfInterestPage() {
  await connection();
  const stats = await getPublicStats(prisma as unknown as StatsDb);
  const company = process.env.NEXT_PUBLIC_COMPANY_NAME || 'Sipiteno Ltd';
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            ← Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Conflict of Interest</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <div className="p-6 bg-blue-50 border-2 border-blue-200 rounded-lg mb-8">
            <h2 className="mt-0 text-blue-900">Full Disclosure</h2>
            <p className="mb-0 text-blue-900">
              The operator of this directory ({company}) also operates paid API endpoints that are listed here. This page explains how we ensure fairness. {stats.listings.firstParty} first-party endpoints are listed, and {stats.listings.verified402} endpoints are currently verified.
            </p>
          </div>

          <h2>What We Operate</h2>
          <p>
            {stats.listings.firstParty} of the endpoints listed in this directory are operated by the directory owner (first-party listings). {stats.listings.verified402} endpoints are currently verified. All other listings are operated by independent third parties. These counts are read from the same source as <Link href="/stats" className="text-blue-600 hover:underline">/stats</Link>.
          </p>

          <h2>How First-Party Listings Are Marked</h2>
          <p>
            First-party listings are clearly identified:
          </p>
          <ul>
            <li><strong>Badge:</strong> Each listing page shows an "Operator-Owned" badge</li>
            <li><strong>Machine-readable:</strong> JSON responses include <code>operator_type: "first_party"</code></li>
            <li><strong>Statistics:</strong> Our <code>/stats</code> endpoint publishes the first-party percentage</li>
            <li><strong>Catalog:</strong> The <code>/catalog.json</code> export marks each first-party listing</li>
          </ul>

          <h2>Fair Treatment Rules</h2>
          <p>
            First-party listings follow the same rules as all other listings:
          </p>

          <h3>1. Ordering: our own listings come first</h3>
          <p>
            The default directory order shows first-party listings (operated by {company}) <strong>first</strong>, then all other listings alphabetically by URL. Each first-party listing carries a visible operator badge and <code>operator_type: &quot;first_party&quot;</code>, so you always know which rows are ours.
          </p>
          <p>
            Apart from this order, first-party listings get no other advantage: the same verification probe, the same rules, no featured or sponsored slots, and search and category filters apply equally.
          </p>

          <p>In the human-facing category pages and category searches, up to 2 active Launch Boost listings are shown first, ahead of all other listings, for 30 days from payment. They carry a Sponsored label. API and agent feeds keep their existing order.</p>

          <h3>2. Excluded from Featured/Sponsored</h3>
          <p>
            First-party listings are <strong>permanently excluded</strong> from:
          </p>
          <ul>
            <li>Featured placement (even if we pay for it)</li>
            <li>Sponsored slots</li>
          </ul>
          <p>
            When featured listings are shown (behind a flag), only third-party listings can appear there.
          </p>

          <h3>3. Same Verification Process</h3>
          <p>
            First-party listings are:
          </p>
          <ul>
            <li>Probed with the same automated checks</li>
            <li>Subject to the same verification criteria</li>
            <li>Shown with the same verification status</li>
            <li>Never given "verified" status without meeting technical requirements</li>
          </ul>

          <h3>4. Same Moderation Rules</h3>
          <p>
            First-party listings must comply with the same:
          </p>
          <ul>
            <li><Link href="/acceptable-use" className="text-blue-600 hover:underline">Acceptable Use Policy</Link></li>
            <li>Content requirements</li>
            <li>Legal requirements</li>
          </ul>
          <p>
            If a first-party listing violates the rules, it is delisted like any other.
          </p>

          <h2>Why We Disclose This</h2>
          <p>
            We believe in <strong>radical transparency</strong>. Users and AI agents deserve to know when a directory operator 
            competes in the marketplace it operates. We disclose this conflict openly and enforce the fair-treatment rules 
            to maintain trust.
          </p>

          <h2>Verification</h2>
          <p>
            You can verify our claims:
          </p>
          <ul>
            <li>Open the directory - first-party results are listed first and carry the operator badge</li>
            <li>Check <code>/api/catalog</code> - see <code>operator_type</code> for every listing</li>
            <li>Review <code>/stats</code> - see the exact first-party percentage</li>
            <li>Inspect featured/sponsored slots (when enabled) - confirm zero first-party presence</li>
          </ul>

          <h2>Questions?</h2>
          <p>
            If you have concerns about fairness or observe ranking bias:
          </p>
          <ul>
            <li>Contact: <Link href="/contact" className="text-blue-600 hover:underline">/contact</Link></li>
            <li>See our <Link href="/methodology" className="text-blue-600 hover:underline">methodology page</Link> for details on ranking</li>
            <li>File a correction request if you observe incorrect <code>operator_type</code> values</li>
          </ul>

          <h2>Competitor Comparison</h2>
          <p>
            For context, most x402 directories are operated by entities that do not sell paid endpoints themselves. 
            The two that position on neutrality explicitly state:
          </p>
          <ul>
            <li>whatagentsbuy: "No service pays to appear here... I hold no position"</li>
            <li>nohumans.directory: "We list nothing we operate"</li>
          </ul>
          <p>
            We acknowledge this is a less neutral position and compensate with transparency and enforceable rules.
          </p>

          <h2>Commitment</h2>
          <p>
            We commit to:
          </p>
          <ul>
            <li>Maintaining these fair-treatment rules as long as the directory operates</li>
            <li>Publishing the live first-party and verified counts from the same source as /stats</li>
            <li>Responding to fairness concerns within 72 hours</li>
            <li>Publishing real, unmanipulated statistics</li>
          </ul>

          <p className="text-sm text-gray-600 mt-8">
            Last updated: December 10, 2026
          </p>
        </div>
      </main>
    </div>
  );
}
