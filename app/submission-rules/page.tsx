import Link from 'next/link';

export default function SubmissionRulesPage() {
  const featuredEnabled = process.env.ENABLE_FEATURED === 'true';
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            ← Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Submission Rules</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <h2>Technical Requirements</h2>
          <p>To be listed, your endpoint must:</p>
          <ul>
            <li>Return HTTP 402 Payment Required status code</li>
            <li>
              Include valid x402 payment requirement headers:
              <ul>
                <li>
                  <code>x-price</code> or <code>x402-price</code>: Price as a decimal
                  number
                </li>
                <li>
                  <code>x-asset</code> or <code>x402-asset</code>: Asset symbol (e.g.,
                  USDC)
                </li>
                <li>
                  <code>x-network</code> or <code>x402-network</code>: Blockchain
                  network (e.g., base)
                </li>
                <li>
                  <code>x-pay-to</code> or <code>x402-pay-to</code>: Valid address
                  for the advertised network (EVM, Solana, or Kaspa)
                </li>
              </ul>
            </li>
            <li>Be accessible from the internet</li>
            <li>Respond within 10 seconds</li>
          </ul>
          <p>
            Public listings are strictly Verified 402 endpoints. Free, queued, invalid, and unverified rows are not public catalog rows.
          </p>

          <h2>Content Policy</h2>
          <p>
            <strong>Not allowed:</strong>
          </p>
          <ul>
            <li>Illegal content or services</li>
            <li>Scams, phishing, or fraudulent endpoints</li>
            <li>
              Spam or endpoints that don't actually provide the advertised service
            </li>
            <li>Malware, viruses, or malicious code</li>
            <li>Content that violates others' intellectual property rights</li>
            <li>Child sexual abuse material</li>
            <li>Non-consensual intimate images</li>
          </ul>

          <h2>Verification Process</h2>
          <ol>
            <li>You submit your endpoint URL and optional metadata</li>
            <li>
              Our system probes your endpoint with a GET request to verify the HTTP 402
              response
            </li>
            <li>
              If valid, your listing appears immediately with a "Verified 402" badge
            </li>
            <li>If invalid, you receive a clear error message explaining why</li>
            <li>
              We may periodically re-verify endpoints to ensure they remain operational
            </li>
          </ol>

          {featuredEnabled && (
            <>
              <h2>Featured Listings</h2>
              <p>Featured placement is optional. Featured listings are labeled as paid placement. The same content policies apply.</p>
            </>
          )}

          <h2>Delisting</h2>
          <p>The operator reserves the right to delist any endpoint that:</p>
          <ul>
            <li>Violates these rules</li>
            <li>Fails re-verification checks</li>
            <li>Is reported for abuse and confirmed to be problematic</li>
            <li>Becomes inaccessible or non-functional</li>
          </ul>
          <p>
            We aim to give advance notice when possible, but may delist immediately for
            serious violations.
          </p>

          <h2>Ranking</h2>
          <p>
            The default directory order is:
          </p>
          <ol>
            <li>Listings operated by the directory owner (first-party, badged)</li>
            <li>Featured listings, only when paid placement is switched on</li>
            <li>Then all other listings, alphabetically by URL</li>
            <li>Search and category filters apply equally to all listings</li>
          </ol>
          <p>
            Operator-owned listings are shown first in the default order and are clearly badged.
            They get no other preferential treatment and are never placed in featured slots.
          </p>

          <h2>No Warranties</h2>
          <p>
            This directory verifies technical x402 setup only. We make no guarantees
            about:
          </p>
          <ul>
            <li>Data quality, accuracy, or completeness</li>
            <li>Uptime or availability</li>
            <li>Pricing changes</li>
            <li>Seller reputation or trustworthiness</li>
          </ul>
          <p>
            Always test endpoints yourself before using them in production. See our{' '}
            <Link href="/terms" className="text-blue-600 hover:underline">
              Terms of Service
            </Link>{' '}
            for full legal disclaimers.
          </p>

          <h2>Updates</h2>
          <p>
            These rules may be updated. Continued listing after changes constitutes
            acceptance of new terms. Major changes will be announced.
          </p>
        </div>
      </main>
    </div>
  );
}
