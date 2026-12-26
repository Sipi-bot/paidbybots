import Link from 'next/link';

export default function AcceptableUsePage() {
  const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'PaidByBots';
  
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            ← Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Acceptable Use Policy</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <p className="text-sm text-gray-600">
            Last updated: December 10, 2026
          </p>

          <h2>Purpose</h2>
          <p>
            This Acceptable Use Policy governs what types of content and services may be listed in {siteName}. 
            It protects users, maintains the directory's integrity, and ensures compliance with applicable laws.
          </p>

          <h2>Prohibited Content</h2>
          <p>
            Endpoints that provide, facilitate, or promote the following are prohibited from listing:
          </p>

          <h3>1. Illegal Content or Services</h3>
          <ul>
            <li>Content that violates Cyprus, EU, or applicable international laws</li>
            <li>Stolen data, credentials, or intellectual property</li>
            <li>Personal data obtained without consent or in violation of GDPR</li>
            <li>Copyright-infringing material without proper licensing</li>
            <li>Services designed to circumvent legal access controls</li>
          </ul>

          <h3>2. Malicious or Harmful Content</h3>
          <ul>
            <li>Malware, viruses, trojans, or other malicious code</li>
            <li>Exploits, vulnerabilities, or zero-day attacks</li>
            <li>Phishing kits, scam infrastructure, or fraud tools</li>
            <li>DDoS-as-a-service or attack infrastructure</li>
            <li>Keyloggers, spyware, or surveillance tools</li>
          </ul>

          <h3>3. Non-Consensual Actions</h3>
          <ul>
            <li>Non-consensual intimate images or deepfakes</li>
            <li>Doxxing services or personal information aggregation without consent</li>
            <li>Stalking or harassment tools</li>
            <li>Unauthorized account access or credential stuffing services</li>
          </ul>

          <h3>4. Exploitation of Minors</h3>
          <ul>
            <li>Any content sexualizing or exploiting minors (zero tolerance)</li>
            <li>Age verification bypass tools</li>
            <li>Services marketed to circumvent parental controls</li>
          </ul>

          <h3>5. Financial Fraud</h3>
          <ul>
            <li>Ponzi schemes, pyramid schemes, or obvious scams</li>
            <li>Fake document generation (IDs, diplomas, certificates)</li>
            <li>Credit card generators or carding tools</li>
            <li>Tax evasion or money laundering facilitation</li>
            <li>Unlicensed securities offerings</li>
          </ul>

          <h3>6. Regulated Services Without Proper Licensing</h3>
          <ul>
            <li>Medical advice, diagnosis, or prescription services without proper licensing</li>
            <li>Legal advice requiring bar admission (jurisdiction-specific)</li>
            <li>Financial advice requiring securities licensing</li>
            <li>Gambling services without proper regulatory approval</li>
          </ul>

          <h2>Acceptable Uses</h2>
          <p>
            The following are explicitly allowed when properly disclosed:
          </p>

          <h3>Lawful Data Services</h3>
          <ul>
            <li>Publicly available data aggregation and APIs</li>
            <li>Licensed datasets (with proof of licensing)</li>
            <li>User-generated content platforms (with proper moderation)</li>
            <li>Web scraping of public data (respecting robots.txt and ToS)</li>
          </ul>

          <h3>AI and Automation Tools</h3>
          <ul>
            <li>LLM APIs, embeddings, and AI inference services</li>
            <li>Content generation, translation, or analysis</li>
            <li>Automation tools for legitimate business purposes</li>
            <li>Testing and QA automation</li>
          </ul>

          <h3>Research and Analysis</h3>
          <ul>
            <li>Market data, financial analytics, and research tools</li>
            <li>Academic research datasets and tools</li>
            <li>Security research tools (when not used maliciously)</li>
            <li>Competitive intelligence (using public data only)</li>
          </ul>

          <h2>Sanctions Compliance</h2>
          <p>
            Endpoints must not:
          </p>
          <ul>
            <li>Be operated from sanctioned jurisdictions (Cuba, Iran, North Korea, Syria, Russia, Belarus, Crimea/Donetsk/Luhansk)</li>
            <li>Serve sanctioned entities or persons on OFAC/EU/UN lists</li>
            <li>Facilitate sanctions evasion</li>
          </ul>
          <p>
            We screen listings against public sanctions lists. Sellers are responsible for their own compliance.
          </p>

          <h2>Payment and Pricing Requirements</h2>
          <p>
            Listed endpoints must:
          </p>
          <ul>
            <li>Actually implement the x402 protocol (return HTTP 402 with valid payment info)</li>
            <li>Have stable pricing (no bait-and-switch after verification)</li>
            <li>Disclose all fees and terms before payment</li>
            <li>Not charge for free public data without adding value</li>
          </ul>

          <h2>Spam and Manipulation</h2>
          <p>
            Prohibited behaviors:
          </p>
          <ul>
            <li>Submitting duplicate listings to game rankings</li>
            <li>Fake reviews or ratings (when features exist)</li>
            <li>Keyword stuffing in descriptions</li>
            <li>Creating listings for endpoints you don't operate (without permission)</li>
            <li>Automated bulk submissions to spam the directory</li>
          </ul>

          <h2>Enforcement</h2>

          <h3>How We Enforce</h3>
          <ul>
            <li>Automated sanctions screening on submission</li>
            <li>User reports via <Link href="/dsa-notice" className="text-blue-600 hover:underline">DSA notice form</Link></li>
            <li>Periodic review of reported listings</li>
            <li>Takedown within 24-72 hours of confirmed violations</li>
          </ul>

          <h3>Penalties</h3>
          <ul>
            <li><strong>First violation:</strong> Warning and listing removal</li>
            <li><strong>Serious violations (illegal content, minors, malware):</strong> Immediate permanent ban, law enforcement referral</li>
            <li><strong>Repeated violations:</strong> Permanent ban from submitting</li>
            <li><strong>Sanctions violations:</strong> Immediate removal, no appeal</li>
          </ul>

          <h3>Appeals</h3>
          <p>
            If you believe your listing was removed in error:
          </p>
          <ul>
            <li>Email {process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[contact email]'} with your endpoint URL</li>
            <li>Explain why the removal was incorrect</li>
            <li>Provide evidence of compliance</li>
            <li>Response within 7 business days</li>
          </ul>
          <p>
            Appeals for serious violations (illegal content, minors, malware, sanctions) are rarely granted.
          </p>

          <h2>Reporting Violations</h2>
          <p>
            To report a listing that violates this policy:
          </p>
          <ul>
            <li>Use our <Link href="/dsa-notice" className="text-blue-600 hover:underline">DSA notice form</Link> (EU users)</li>
            <li>Email {process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[contact email]'} with the endpoint URL and explanation</li>
            <li>For illegal content involving minors, also report to <a href="https://www.cybertip.org" className="text-blue-600 hover:underline" target="_blank" rel="noopener noreferrer">NCMEC CyberTipline</a></li>
          </ul>

          <h2>Changes to This Policy</h2>
          <p>
            We may update this policy to reflect:
          </p>
          <ul>
            <li>New legal requirements</li>
            <li>Emerging abuse patterns</li>
            <li>Community feedback</li>
          </ul>
          <p>
            Changes are posted here with an updated date. Continued use of {siteName} constitutes acceptance of the updated policy.
          </p>

          <h2>Disclaimer</h2>
          <p>
            This policy does not create legal obligations beyond those already required by law. 
            We are a hosting service provider under the EU Digital Services Act (DSA) and act on 
            actual knowledge of illegal content. See our <Link href="/terms" className="text-blue-600 hover:underline">Terms of Service</Link> for 
            our full legal disclaimers.
          </p>

          <h2>Related Pages</h2>
          <ul>
            <li><Link href="/terms" className="text-blue-600 hover:underline">Terms of Service</Link></li>
            <li><Link href="/privacy" className="text-blue-600 hover:underline">Privacy Policy</Link></li>
            <li><Link href="/methodology" className="text-blue-600 hover:underline">Verification Methodology</Link></li>
            <li><Link href="/dsa-notice" className="text-blue-600 hover:underline">DSA Notice Form</Link></li>
            <li><Link href="/imprint" className="text-blue-600 hover:underline">Imprint</Link></li>
          </ul>
        </div>
      </main>
    </div>
  );
}
