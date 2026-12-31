import Link from 'next/link';

export default function MethodologyPage() {
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
  
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            ← Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Verification Methodology</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <p className="text-sm text-gray-600">
            Last updated: December 27, 2026
          </p>

          <div className="p-6 bg-yellow-50 border-2 border-yellow-300 rounded-lg mb-8">
            <h2 className="mt-0 text-yellow-900">Important Disclaimer</h2>
            <p className="mb-0 text-yellow-900">
              <strong>Verification does NOT guarantee:</strong> uptime, data quality, pricing fairness, 
              seller trustworthiness, legal compliance, or that payment will actually unlock the promised data. 
              We verify technical x402 protocol compliance only.
            </p>
          </div>

          <h2>What We Verify</h2>

          <h3>1. HTTP 402 Response</h3>
          <p>
            We send an unpaid GET or HEAD request to the endpoint and check that:
          </p>
          <ul>
            <li>The response status is <code>402 Payment Required</code></li>
            <li>The response is NOT 200, 404, 500, or timeout</li>
            <li>The endpoint responds within 10 seconds</li>
          </ul>
          <p>
            <strong>What this proves:</strong> The endpoint is reachable and returns the correct HTTP status.
          </p>
          <p>
            <strong>What this does NOT prove:</strong> That the endpoint will work after payment, 
            that it will stay online, or that it delivers quality data.
          </p>

          <h3>1b. MCP JSON-RPC payment challenges</h3>
          <p>
            Some MCP servers keep Streamable HTTP at status 200 and put the x402 challenge on <code>tools/call</code>.
            When GET and POST do not return 402 and the URL looks like MCP, we initialize if needed, list tools, and call the first tool with unpaid placeholder arguments.
            A valid challenge in the <code>PAYMENT-REQUIRED</code> header, in <code>result._meta</code> under <code>x402/payment-required</code>, or in JSON-RPC <code>error.data</code> is accepted with the same payTo, network, and asset rules as HTTP 402.
            HTTP 200 without a challenge stays unverified. The probe never sends a payment.
          </p>

          <h3>2. x402 Protocol Compliance</h3>
          <p>
            We verify that the 402 response includes payment requirements in one of these formats:
          </p>
          <ul>
            <li><strong>v1 (JSON body):</strong> Contains <code>x402Version</code> and <code>accepts</code> array with payment options</li>
            <li><strong>v2 (header):</strong> Contains <code>PAYMENT-REQUIRED</code> header with base64-encoded JSON</li>
          </ul>
          <p>
            <strong>What this proves:</strong> The endpoint implements the x402 standard correctly.
          </p>
          <p>
            <strong>What this does NOT prove:</strong> That the pricing is fair, that payment will be accepted, 
            or that the specified wallet address is legitimate.
          </p>

          <h3>3. Payment Requirements Parsing</h3>
          <p>
            We extract and validate these fields:
          </p>
          <ul>
            <li><strong>Network:</strong> CAIP-2 format (e.g., <code>eip155:8453</code> for Base, <code>kaspa:mainnet</code> for Kaspa)</li>
            <li><strong>Asset:</strong> Token symbol (e.g., <code>USDC</code> or <code>KAS</code>)</li>
            <li><strong>Amount:</strong> Atomic units, converted with the asset decimals when those decimals are known</li>
            <li><strong>Pay To:</strong> EVM addresses are checksummed and lowercased. Kaspa addresses keep the <code>kaspa:</code> or <code>kaspatest:</code> prefix and must pass the Kaspa checksum.</li>
          </ul>
          <p>
            <strong>What this proves:</strong> The payment requirements are machine-readable and parseable.
          </p>
          <p>
            <strong>What this does NOT prove:</strong> That the wallet address is controlled by the claimed seller, 
            that the price is accurate or competitive, or that the payment will be honored.
          </p>

          <h3>4. SSRF Protection</h3>
          <p>
            We refuse to probe:
          </p>
          <ul>
            <li>Private IP addresses (10.x, 192.168.x, 172.16-31.x, 127.x, 169.254.x)</li>
            <li>Localhost, .local domains, or link-local addresses</li>
            <li>Non-HTTP protocols (file://, ftp://, etc.)</li>
          </ul>
          <p>
            This protects our infrastructure from Server-Side Request Forgery attacks.
          </p>

          <h2>What We Do NOT Verify</h2>

          <h3>❌ Uptime or Reliability</h3>
          <p>
            We probe unverified third-party routes in batches through the day, and retry a failed probe about once a day. A passing check can still go stale, because:
          </p>
          <ul>
            <li>An endpoint passing verification may go offline immediately after</li>
            <li>Intermittent downtime between our checks is not detected</li>
            <li>High traffic or rate limiting may cause failures we don't see</li>
          </ul>
          <p>
            <strong>Use our MCP <code>check_before_pay</code> tool to test live before paying.</strong>
          </p>

          <h3>❌ Data Quality or Accuracy</h3>
          <p>
            We do NOT:
          </p>
          <ul>
            <li>Pay for data to verify it's delivered</li>
            <li>Check if data is accurate, complete, or up-to-date</li>
            <li>Verify that data matches the description</li>
            <li>Test if the data is worth the price</li>
          </ul>
          <p>
            <strong>We only verify that the endpoint asks for payment correctly.</strong>
          </p>

          <h3>❌ Seller Identity or Trustworthiness</h3>
          <p>
            We do NOT:
          </p>
          <ul>
            <li>Verify that the seller is who they claim to be</li>
            <li>Check business licenses or registrations</li>
            <li>Verify that the wallet address belongs to the seller</li>
            <li>Assess reputation or past behavior</li>
            <li>Check for sanctions beyond basic screening</li>
          </ul>
          <p>
            Listings can be claimed by domain owners (see <Link href="/claim" className="text-blue-600 hover:underline">claim process</Link>), 
            but this only proves domain control, not identity.
          </p>

          <h3>❌ Legal Compliance</h3>
          <p>
            We do NOT:
          </p>
          <ul>
            <li>Verify that the data is legally sourced</li>
            <li>Check for copyright, trademark, or IP violations</li>
            <li>Verify compliance with GDPR, CCPA, or other privacy laws</li>
            <li>Ensure the seller has proper licenses (e.g., for financial data)</li>
          </ul>
          <p>
            Sellers warrant compliance (see <Link href="/terms" className="text-blue-600 hover:underline">Terms</Link>), 
            but we don't independently verify it. We respond to legal takedown requests.
          </p>

          <h3>❌ Pricing Fairness</h3>
          <p>
            We do NOT:
          </p>
          <ul>
            <li>Judge if prices are "reasonable" or competitive</li>
            <li>Compare prices across similar endpoints</li>
            <li>Verify that free public data isn't being resold at markup</li>
            <li>Check for hidden fees or bait-and-switch tactics</li>
          </ul>
          <p>
            We display the price the endpoint reports. Users must assess value themselves.
          </p>

          <h2>Verification Frequency</h2>
          <table className="min-w-full border border-gray-300">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 px-4 py-2 text-left">Event</th>
                <th className="border border-gray-300 px-4 py-2 text-left">Timing</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Initial submission</td>
                <td className="border border-gray-300 px-4 py-2">Immediate automated probe</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Periodic re-check</td>
                <td className="border border-gray-300 px-4 py-2">Every 6 hours for oldest-checked listings</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">On-demand check</td>
                <td className="border border-gray-300 px-4 py-2">Via MCP <code>check_before_pay</code> tool (1/hour/endpoint max)</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">After price change</td>
                <td className="border border-gray-300 px-4 py-2">If claimed, next periodic check</td>
              </tr>
            </tbody>
          </table>

          <h2>Rate Limiting</h2>
          <p>
            To respect sellers and prevent abuse:
          </p>
          <ul>
            <li><strong>Max 1 probe per endpoint per hour</strong></li>
            <li>Always unpaid GET or HEAD requests</li>
            <li>User-Agent: <code>PaidByBotsProbe/1.0 (+https://paidbybots.com/contact)</code></li>
            <li>10-second timeout per request</li>
            <li>Respects <code>robots.txt</code> and <code>429 Retry-After</code> headers</li>
          </ul>

          <h2>How Timestamps Work</h2>

          <h3>Last Checked</h3>
          <p>
            Shows when we last successfully probed the endpoint and got a valid 402 response.
          </p>
          <ul>
            <li><strong>Green (under 24 hours ago):</strong> Recently verified</li>
            <li><strong>Yellow (1-7 days ago):</strong> Stale but likely working</li>
            <li><strong>Red (over 7 days ago):</strong> Very stale, may be offline</li>
          </ul>

          <h3>Price Stable Since</h3>
          <p>
            Shows when the endpoint's price last changed (if claimed and tracked).
          </p>
          <ul>
            <li>Only available for claimed listings</li>
            <li>Reset when price changes by more than 5%</li>
            <li>Longer stability suggests more reliable pricing</li>
          </ul>

          <h2>Corrections Process</h2>

          <h3>Reporting Incorrect Information</h3>
          <p>
            If a listing has incorrect information:
          </p>
          <ul>
            <li><strong>If you own the endpoint:</strong> <Link href="/claim" className="text-blue-600 hover:underline">Claim it</Link> and edit the listing</li>
            <li><strong>If you're a user:</strong> Email {process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[contact email]'} with:
              <ul>
                <li>Endpoint URL</li>
                <li>What's incorrect</li>
                <li>How to verify the correction</li>
              </ul>
            </li>
          </ul>

          <h3>Response Time</h3>
          <ul>
            <li><strong>Critical errors (wrong payment address, illegal content):</strong> 24 hours</li>
            <li><strong>Incorrect metadata (description, category):</strong> 7 days</li>
            <li><strong>Disputed pricing:</strong> We display what the endpoint reports; sellers control this</li>
          </ul>

          <h3>Corrections Log</h3>
          <p>
            We maintain a public log of corrections at <code>/corrections</code> (coming soon).
          </p>

          <h2>Disputes</h2>

          <h3>If Your Endpoint Fails Verification</h3>
          <p>
            Common reasons and fixes:
          </p>
          <ul>
            <li><strong>Not returning 402:</strong> Ensure your endpoint returns HTTP status 402</li>
            <li><strong>Missing payment info:</strong> Include x402 v1 JSON body or v2 PAYMENT-REQUIRED header</li>
            <li><strong>Timeout:</strong> Respond within 10 seconds</li>
            <li><strong>Invalid CAIP-2 network:</strong> Use format <code>eip155:8453</code>, not <code>base</code></li>
            <li><strong>Missing fields:</strong> Include network, asset, amount, payTo in <code>accepts</code> array</li>
          </ul>
          <p>
            The MCP tool <code>check_before_pay</code> probes a URL and reports the 402 result. There is no <code>POST /v1/check</code> endpoint.
          </p>

          <h3>False Negatives</h3>
          <p>
            If your endpoint implements x402 correctly but fails our verification:
          </p>
          <ul>
            <li>Email {process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[contact email]'} with endpoint URL</li>
            <li>Include a sample 402 response (headers and body)</li>
            <li>We'll investigate and fix our probe if needed</li>
          </ul>

          <h2>Transparency</h2>

          <h3>What We Publish</h3>
          <ul>
            <li><strong>Verification status:</strong> Pass/fail and reason</li>
            <li><strong>Last checked timestamp:</strong> When we last probed</li>
            <li><strong>Price history:</strong> For claimed listings</li>
            <li><strong>Probe failures:</strong> Count and last error message</li>
          </ul>

          <h3>What We Don't Publish</h3>
          <ul>
            <li>Full HTTP responses from probes (privacy)</li>
            <li>Seller contact info from imports (GDPR)</li>
            <li>IP addresses of probe infrastructure (security)</li>
          </ul>


          <h2>How verification works</h2>
          <p>
            We probe an endpoint unpaid, with a valid example input where the manifest or listing
            provides one. A listing earns Verified 402 only when the probe returns HTTP 402 with a
            parseable x402 challenge that states price, network and payTo address. A probe proves
            that at probe time the endpoint asked for payment correctly. It does not prove the paid
            response is correct, useful or worth the price.
          </p>

          <h2>Invalid input and 400 responses</h2>
          <p>
            Some endpoints return HTTP 400 for invalid input and HTTP 402 for valid unpaid input.
            Our verifier probes with valid example input, so a correct 400 for empty or malformed
            requests does not fail verification. Generic agent clients may still stop at the first
            400 they see, which is why a recovery path in the 400 body matters for sales.
          </p>

          <h2>Headers</h2>
          <p>
            We parse the payment challenge from the response body and from payment headers. Sellers
            should send one clear challenge that agrees in every place it appears: same version,
            same price, same network, same payTo address. If the header says one x402 version and
            the body says another, we flag the mismatch in the health report.
          </p>

          <h2>Sample size and cutoffs</h2>
          <p>
            Directory counts change as probes run. Any count we publish is a snapshot at a stated
            time, not a permanent total. Health reports state how many routes were probed, how
            many passed, and which routes failed, so a seller can reproduce the result route by
            route.
          </p>

          <h2>Re-verification</h2>
          <p>
            Free submissions join the regular probe queue. After a seller fixes an endpoint,
            re-verification is free: reply to the health report thread or resubmit the route, and
            we re-probe and update the listing. Paid Fast-Track buys an immediate probe. It does
            not buy a pass.
          </p>

          <h2>Sponsored placements</h2>
          <p>
            Sponsored placements are labelled Sponsored on the card and in machine readable exports
            with sponsored set to true. Sponsorship never changes verification status, probe
            results or any score. In the human-facing category pages and category searches, up to 2 active Launch Boost listings are shown first, ahead of all other listings, for 30 days from payment. They carry a Sponsored label. API and agent feeds keep their existing order. A sponsored endpoint that fails its check shows the failing
            status like any other listing. First party Sipiteno listings are labelled as operated
            by Sipiteno and are not sold as sponsored slots.
          </p>

          <h2>Attribution proof</h2>
          <p>
            Verification and payment attribution are different checks. A probe proves an endpoint
            asked for payment correctly at probe time. It does not prove a buyer paid, and it
            never creates commission.
          </p>
          <p>
            Under a header attribution agreement, a call counts only with both proofs from the{' '}
            <Link href="/attribution-spec" className="text-blue-600 hover:underline">attribution spec</Link>:
            a valid <code>X-PaidByBots-Ref</code> marker in the seller log for the paid request,
            and a settled transaction hash that pays the seller payTo address from an external
            buyer. The flagged test starts with an unpaid 402 request carrying the header, so
            header capture is proved with no paid spend. Commission is zero until a settled
            flagged test matches marker to hash. Discovery carries{' '}
            <code>revshare_ready: false</code> until then.
          </p>
          <p>
            Signed receipts are a published schema and verification specification only. Key
            publication is pending, so no receipt signature can be verified today and no
            commission depends on one.
          </p>

          <h2>Related Pages</h2>
          <ul>
            <li><Link href="/terms" className="text-blue-600 hover:underline">Terms of Service</Link> - Legal disclaimers and warranties</li>
            <li><Link href="/acceptable-use" className="text-blue-600 hover:underline">Acceptable Use</Link> - What content is prohibited</li>
            <li><Link href="/claim" className="text-blue-600 hover:underline">Claim Your Listing</Link> - Edit and control your endpoint</li>
            <li><Link href="/stats" className="text-blue-600 hover:underline">Statistics</Link> - Verification success rates</li>
            <li><Link href="/attribution-spec" className="text-blue-600 hover:underline">Attribution spec</Link> - Header marker, settled hash proof, flagged test</li>
          </ul>
        </div>
      </main>
    </div>
  );
}
