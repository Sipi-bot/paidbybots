import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { prisma } from '@/lib/db';
import { getPublicStats, type StatsDb } from '@/lib/stats';

export const instant = false;

export const metadata: Metadata = {
  title: 'About',
  description: 'How PaidByBots verifies agent-payable APIs, including the live first-party and verified counts.',
  alternates: { canonical: '/about' },
};

export default async function AboutPage() {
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
          <h1 className="text-3xl font-bold text-gray-900 mt-4">About</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <h2>What is this directory?</h2>
          <p>
            This is a public directory of verified x402 API endpoints. x402 (HTTP 402
            Payment Required) is an emerging standard for agent-payable HTTP APIs that
            accept cryptocurrency payments, typically USDC on Base, before delivering
            data.
          </p>

          <h2>How it works</h2>
          <p>
            Sellers can submit their x402 endpoints for free. We automatically probe
            each endpoint to verify it returns HTTP 402 with valid payment requirements.
            Valid endpoints are listed immediately.
          </p>
          <p>
            Buyers (humans and AI agents) can browse, search, and discover x402 APIs.
            The directory provides both a web interface and machine-readable formats
            (JSON catalog and llms.txt).
          </p>

          <h2>Featured Listings</h2>
          <p>
            Sellers can optionally pay for featured placement via x402 itself (USDC on
            Base). Featured listings are clearly labeled as paid placement and appear at
            the top of search results.
          </p>

          <h2 className="text-red-700">Conflict of Interest Disclosure</h2>
          <div className="p-4 bg-red-50 border-2 border-red-300 rounded not-prose">
            <p className="text-sm text-red-900 mb-2">
              <strong>Important:</strong> {stats.listings.firstParty} endpoints listed in this
              directory are operated by the directory owner, {company}.{' '}
              {stats.listings.verified402} endpoints are currently verified. These counts are
              read from the same source as{' '}
              <Link href="/stats" className="underline">
                /stats
              </Link>
              .
            </p>
            <p className="text-sm text-red-900 mb-2">
              These operator-owned listings are clearly marked with a badge and follow
              exactly the same listing rules and verification process as all other endpoints.
              They are shown first in the default directory order; that is the only
              difference, and it is disclosed here and on the conflict of interest page.
            </p>
            <p className="text-sm text-red-900">
              We accept listings from any seller under the same rules, and compete on
              the same terms. This full-disclosure policy ensures transparency while
              operating in a space we actively participate in as a seller.
            </p>
          </div>

          <h2>Verification</h2>
          <p>
            We verify that endpoints return HTTP 402 and include valid x402 payment
            requirements (price, asset, network, payTo address). Verification status is
            shown on each listing and can be re-checked periodically.
          </p>
          <p>
            <strong>Note:</strong> Verification confirms the technical x402 setup only.
            It does not guarantee the quality, accuracy, or safety of the data provided
            by the endpoint. Always review the seller information and test endpoints
            before integrating them into production systems.
          </p>

          <h2>Operated by</h2>
          <p>
            This directory is operated by <strong>{company}</strong>
            <br />
            {process.env.NEXT_PUBLIC_COMPANY_LOCATION && (
              <span>Location: {process.env.NEXT_PUBLIC_COMPANY_LOCATION}</span>
            )}
          </p>

          <h2>Contact</h2>
          <p>
            Questions and listing reports go to the{' '}
            <Link href="/contact" className="text-blue-600 hover:underline">
              contact page
            </Link>
            . Also see the{' '}
            <Link href="/submission-rules" className="text-blue-600 hover:underline">
              submission rules
            </Link>{' '}
            and{' '}
            <Link href="/terms" className="text-blue-600 hover:underline">
              terms of service
            </Link>
            .
          </p>

          <h2>Machine-Readable Access</h2>
          <ul>
            <li>
              <a href="/api/catalog" className="text-blue-600 hover:underline">
                JSON Catalog
              </a>{' '}
              - Complete directory in structured JSON format
            </li>
            <li>
              <a href="/llms.txt" className="text-blue-600 hover:underline">
                llms.txt
              </a>{' '}
              - AI-readable directory format
            </li>
          </ul>
        </div>
      </main>
    </div>
  );
}
