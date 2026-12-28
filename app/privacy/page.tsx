import Link from 'next/link';

export default function PrivacyPage() {
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
  const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME || 'Sipiteno Ltd';
  const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[contact email]';
  
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            ← Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Privacy Policy</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <p className="text-sm text-gray-600">
            Last updated: December 10, 2026
          </p>

          <div className="p-6 bg-green-50 border-2 border-green-300 rounded-lg mb-8">
            <h2 className="mt-0 text-green-900">Privacy-First Approach</h2>
            <ul className="mb-0 text-green-900">
              <li><strong>No advertising IDs</strong> - We do not sell traffic or run ad pixels</li>
              <li><strong>No accounts</strong> - No passwords, no stored credentials</li>
              <li><strong>Hashed IPs</strong> - IP addresses are one-way hashed with daily salt</li>
              <li><strong>30-day retention</strong> - Logs deleted after 30 days</li>
              <li><strong>No email storage from imports</strong> - Imported data never includes personal contact info</li>
            </ul>
          </div>

          <h2>1. Controller Information (GDPR Art. 13(1)(a))</h2>
          <p>
            <strong>Data Controller:</strong><br />
            {companyName}<br />
            {process.env.NEXT_PUBLIC_COMPANY_LOCATION || 'Larnaca, Cyprus'}<br />
            Registration: {process.env.NEXT_PUBLIC_COMPANY_REGISTRATION || '[To be added]'}<br />
            VAT: {process.env.NEXT_PUBLIC_COMPANY_VAT || '[To be added]'}
          </p>
          <p>
            <strong>Contact for Privacy Matters:</strong><br />
            Email: {contactEmail}<br />
            Imprint: <Link href="/imprint" className="text-blue-600 hover:underline">/imprint</Link>
          </p>

          <h2>2. What Personal Data We Process</h2>

          <h3>2.1 When You Submit an Endpoint</h3>
          <table className="min-w-full border border-gray-300 my-4">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 px-4 py-2 text-left">Data</th>
                <th className="border border-gray-300 px-4 py-2 text-left">Purpose</th>
                <th className="border border-gray-300 px-4 py-2 text-left">Legal Basis</th>
                <th className="border border-gray-300 px-4 py-2 text-left">Retention</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Endpoint URL</td>
                <td className="border border-gray-300 px-4 py-2">Directory listing</td>
                <td className="border border-gray-300 px-4 py-2">Consent (submission)</td>
                <td className="border border-gray-300 px-4 py-2">Until removal requested</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Name, description</td>
                <td className="border border-gray-300 px-4 py-2">Directory listing</td>
                <td className="border border-gray-300 px-4 py-2">Consent (submission)</td>
                <td className="border border-gray-300 px-4 py-2">Until removal requested</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Hashed submission IP</td>
                <td className="border border-gray-300 px-4 py-2">Spam prevention</td>
                <td className="border border-gray-300 px-4 py-2">Legitimate interest</td>
                <td className="border border-gray-300 px-4 py-2">30 days</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Timestamp</td>
                <td className="border border-gray-300 px-4 py-2">Sorting, freshness</td>
                <td className="border border-gray-300 px-4 py-2">Legitimate interest</td>
                <td className="border border-gray-300 px-4 py-2">Until removal requested</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Verification results</td>
                <td className="border border-gray-300 px-4 py-2">Quality assurance</td>
                <td className="border border-gray-300 px-4 py-2">Legitimate interest</td>
                <td className="border border-gray-300 px-4 py-2">Until removal requested</td>
              </tr>
            </tbody>
          </table>

          <h3>2.2 When You Browse the Directory</h3>
          <ul>
            <li><strong>Hashed IP address</strong> - One-way SHA-256 hash with daily rotating salt (cannot be reversed)</li>
            <li><strong>User-Agent string</strong> - Browser/client type (for analytics, e.g., "how many AI agents vs humans")</li>
            <li><strong>Requested URL</strong> - Which listings you viewed</li>
            <li><strong>Timestamp</strong> - When you accessed the site</li>
          </ul>
          <p>
            <strong>Purpose:</strong> Aggregate statistics (distinct visitors, popular listings)<br />
            <strong>Legal basis:</strong> Legitimate interest (service improvement, security)<br />
            <strong>Retention:</strong> 30 days, then permanently deleted
          </p>

          <h3>2.3 When You Claim a Listing</h3>
          <ul>
            <li><strong>Verification proof</strong> - Well-known file, DNS record, or wallet signature (not stored after verification)</li>
            <li><strong>Email address</strong> - For claim confirmation only (optional, deleted after confirmation unless you opt in to notifications)</li>
            <li><strong>Claim timestamp</strong> - When you claimed</li>
          </ul>
          <p>
            <strong>Legal basis:</strong> Performance of contract (claim service)<br />
            <strong>Retention:</strong> Proof deleted immediately, email deleted after 24h unless opt-in
          </p>

          <h3>2.4 When You Unlock a Seller Health Report</h3>
          <ul>
            <li><strong>Email address</strong> - To send the full report and, with consent, occasional PaidByBots updates</li>
            <li><strong>Domain and score</strong> - Which domain was checked and the score at that time</li>
            <li><strong>Consent</strong> - Whether you agreed to the email and updates</li>
            <li><strong>Campaign parameters</strong> - utm_source, utm_medium, utm_campaign, utm_content, utm_term, and the page path, when present</li>
          </ul>
          <p>
            <strong>Legal basis:</strong> Consent<br />
            <strong>Retention:</strong> Until you ask us to delete the lead
          </p>

          <h3>2.5 When product analytics is enabled</h3>
          <p>
            Vercel Web Analytics records aggregate page views, referrers, and campaign parameters such as <code>utm_source</code> so we can see which outreach links were used. If <code>NEXT_PUBLIC_POSTHOG_KEY</code> is set, PostHog also records page views and campaign parameters.
          </p>

          <h3>2.6 When a buyer uses a revshare referral URL or MCP call_service</h3>
          <ul>
            <li><strong>Listing and partner id</strong> - Which revshare listing was reached through PaidByBots</li>
            <li><strong>Channel and agent identifier</strong> - Referral proxy or MCP, plus an optional agent id</li>
            <li><strong>Hashed IP and user-agent</strong> - Same hashing as other access logs</li>
            <li><strong>Payer wallet</strong> - Read from the buyer&apos;s payment header on a paid referred call, and later matched to public Base USDC transfers</li>
            <li><strong>First-referral timestamp</strong> - Starts the 30-day attribution window</li>
          </ul>
          <p>
            <strong>Purpose:</strong> Produce a monthly partner statement of claimable transaction hashes<br />
            <strong>Legal basis:</strong> Legitimate interest (performing the published revshare terms)<br />
            <strong>Retention:</strong> Kept for the partner statement and dispute period. Payment signatures are forwarded and not stored.
          </p>

          <h3>2.7 Data We Do NOT Collect</h3>
          <ul>
            <li>❌ Advertising IDs</li>
            <li>❌ Email addresses from imports (x402 List, nohumans, MCP Registry)</li>
            <li>❌ Names from imports</li>
            <li>❌ Geolocation beyond country (for GDPR compliance only)</li>
            <li>❌ Payment details (we see transaction hashes on-chain, not card numbers or personal banking info)</li>
            <li>❌ Passwords or authentication credentials</li>
          </ul>

          <h2>3. Legal Bases for Processing (GDPR Art. 6)</h2>
          <table className="min-w-full border border-gray-300 my-4">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 px-4 py-2 text-left">Processing Activity</th>
                <th className="border border-gray-300 px-4 py-2 text-left">Legal Basis</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Directory listings</td>
                <td className="border border-gray-300 px-4 py-2">Consent (Art. 6(1)(a)) - via submission or claim</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Spam prevention</td>
                <td className="border border-gray-300 px-4 py-2">Legitimate interest (Art. 6(1)(f)) - service integrity</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Aggregate statistics</td>
                <td className="border border-gray-300 px-4 py-2">Legitimate interest (Art. 6(1)(f)) - service improvement</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Security logs</td>
                <td className="border border-gray-300 px-4 py-2">Legitimate interest (Art. 6(1)(f)) - fraud prevention</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Legal compliance (DSA)</td>
                <td className="border border-gray-300 px-4 py-2">Legal obligation (Art. 6(1)(c)) - EU Digital Services Act</td>
              </tr>
            </tbody>
          </table>

          <h2>4. Data Sharing (GDPR Art. 13(1)(e))</h2>

          <h3>4.1 Public Data</h3>
          <p>
            Listings are <strong>publicly visible by design</strong>. When you submit or claim an endpoint, you consent to public display of:
          </p>
          <ul>
            <li>Endpoint URL</li>
            <li>Name, description, category</li>
            <li>Pricing and payment info</li>
            <li>Verification status and timestamp</li>
            <li>"Claimed" badge (but not your identity)</li>
          </ul>

          <h3>4.2 Who We Share With</h3>
          <ul>
            <li><strong>Hosting provider (Vercel):</strong> Server logs, infrastructure (Data Processing Agreement in place)</li>
            <li><strong>Database provider:</strong> PostgreSQL or SQLite (self-hosted or managed, DPA in place)</li>
            <li><strong>Base blockchain:</strong> On-chain USDC transactions are public by nature</li>
            <li><strong>Law enforcement:</strong> Only when legally required (court order, serious crimes)</li>
          </ul>

          <h3>4.3 Who We Do NOT Share With</h3>
          <ul>
            <li>❌ Advertisers or data brokers</li>
            <li>❌ Social media networks</li>
            <li>❌ Email marketing services</li>
          </ul>

          <h2>5. Data Retention (GDPR Art. 13(2)(a))</h2>
          <table className="min-w-full border border-gray-300 my-4">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 px-4 py-2 text-left">Data Type</th>
                <th className="border border-gray-300 px-4 py-2 text-left">Retention Period</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Active listings</td>
                <td className="border border-gray-300 px-4 py-2">Until removal requested (honored within 72h)</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Hashed access logs</td>
                <td className="border border-gray-300 px-4 py-2">30 days, then permanently deleted</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Claim verification proofs</td>
                <td className="border border-gray-300 px-4 py-2">Deleted immediately after verification</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">Claim emails</td>
                <td className="border border-gray-300 px-4 py-2">24 hours (unless opt-in for notifications)</td>
              </tr>
              <tr>
                <td className="border border-gray-300 px-4 py-2">DSA takedown records</td>
                <td className="border border-gray-300 px-4 py-2">6 months (legal obligation)</td>
              </tr>
            </tbody>
          </table>

          <h2>6. Your Rights (GDPR Chapter III)</h2>

          <h3>6.1 Right to Access (Art. 15)</h3>
          <p>
            Request a copy of your data: Email {contactEmail} with your endpoint URL or hashed IP (we can't reverse it, so access requests are limited).
          </p>

          <h3>6.2 Right to Rectification (Art. 16)</h3>
          <p>
            Correct inaccurate data: <Link href="/claim" className="text-blue-600 hover:underline">Claim your listing</Link> and edit it, or email us.
          </p>

          <h3>6.3 Right to Erasure / "Right to be Forgotten" (Art. 17)</h3>
          <p>
            Remove your listing: See <Link href="/claim" className="text-blue-600 hover:underline">/claim</Link> for one-click removal (72-hour SLA).
          </p>

          <h3>6.4 Right to Restriction (Art. 18)</h3>
          <p>
            Pause processing while disputing accuracy: Email {contactEmail} - we'll mark the listing "disputed" until resolved.
          </p>

          <h3>6.5 Right to Data Portability (Art. 20)</h3>
          <p>
            Export your data in JSON format: Email {contactEmail} - we'll provide a machine-readable file within 30 days.
          </p>

          <h3>6.6 Right to Object (Art. 21)</h3>
          <p>
            Object to processing: For directory listings, this is equivalent to removal (see 6.3). For analytics, hashed IPs cannot be linked to you.
          </p>

          <h3>6.7 Right to Lodge a Complaint (Art. 77)</h3>
          <p>
            Unhappy with our data practices? Contact:
          </p>
          <ul>
            <li><strong>Cyprus Commissioner for Personal Data Protection</strong></li>
            <li>Website: <a href="https://www.dataprotection.gov.cy" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">dataprotection.gov.cy</a></li>
          </ul>

          <h2>7. International Data Transfers</h2>
          <p>
            Our infrastructure may be in:
          </p>
          <ul>
            <li><strong>EU</strong> - Primary hosting location (GDPR-compliant)</li>
            <li><strong>United States</strong> - Vercel edge network (Data Privacy Framework adequacy decision)</li>
          </ul>
          <p>
            All transfers comply with GDPR Chapter V requirements.
          </p>

          <h2>8. Security Measures (GDPR Art. 32)</h2>
          <ul>
            <li><strong>Hashing:</strong> All stored IPs are one-way SHA-256 hashed with daily rotating salt</li>
            <li><strong>Encryption:</strong> HTTPS/TLS 1.3 for all connections</li>
            <li><strong>Access control:</strong> Database access restricted to authorized personnel only</li>
            <li><strong>Rate limiting:</strong> 5 requests/minute/IP to prevent abuse</li>
            <li><strong>SSRF protection:</strong> Probe infrastructure blocks private IPs</li>
            <li><strong>No password storage:</strong> No login system = no password breaches</li>
          </ul>

          <h2>9. Children's Privacy</h2>
          <p>
            This service is not directed at children under 16. We do not knowingly collect data from minors. 
            If you're a parent and believe your child submitted data, email {contactEmail} for immediate removal.
          </p>

          <h2>10. Changes to This Policy</h2>
          <p>
            We may update this policy to:
          </p>
          <ul>
            <li>Reflect new features</li>
            <li>Comply with new laws</li>
            <li>Improve clarity</li>
          </ul>
          <p>
            Changes are posted here with an updated date. Significant changes will be announced on the homepage.
          </p>

          <h2>11. Cookies and analytics</h2>
          <p>
            We do not use:
          </p>
          <ul>
            <li>❌ Marketing cookies</li>
            <li>❌ Social media pixels</li>
            <li>❌ Google Analytics or Mixpanel</li>
          </ul>
          <p>
            Vercel Web Analytics counts aggregate visits and campaign parameters. When PostHog is configured, that script may store analytics identifiers in the browser so repeat visits and campaign parameters can be counted. Theme preference is stored in localStorage.
          </p>

          <h2>12. Contact Us</h2>
          <p>
            For privacy questions, data requests, or complaints:
          </p>
          <ul>
            <li><strong>Email:</strong> {contactEmail}</li>
            <li><strong>Response time:</strong> 30 days maximum (Art. 12(3))</li>
            <li><strong>Imprint:</strong> <Link href="/imprint" className="text-blue-600 hover:underline">/imprint</Link></li>
          </ul>

          <h2>Related Pages</h2>
          <ul>
            <li><Link href="/terms" className="text-blue-600 hover:underline">Terms of Service</Link></li>
            <li><Link href="/acceptable-use" className="text-blue-600 hover:underline">Acceptable Use Policy</Link></li>
            <li><Link href="/methodology" className="text-blue-600 hover:underline">Verification Methodology</Link></li>
            <li><Link href="/claim" className="text-blue-600 hover:underline">Claim or Remove Your Listing</Link></li>
            <li><Link href="/imprint" className="text-blue-600 hover:underline">Imprint</Link></li>
          </ul>
        </div>
      </main>
    </div>
  );
}
