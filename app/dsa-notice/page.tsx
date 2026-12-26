import Link from 'next/link';

export default function DSANoticePage() {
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
          <h1 className="text-3xl font-bold text-gray-900 mt-4">DSA Notice & Takedown</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <p className="text-sm text-gray-600">
            Last updated: December 10, 2026
          </p>

          <h2>EU Digital Services Act (DSA) Compliance</h2>
          <p>
            {siteName} is a hosting service provider under the EU Digital Services Act (DSA). 
            This page explains your rights to report illegal content and how we handle reports.
          </p>

          <h2>Notice & Action Mechanism (Art. 16 DSA)</h2>
          <p>
            If you believe a listing in {siteName} contains or facilitates illegal content or activity, 
            you can file a notice. We will review and act on notices that meet DSA requirements.
          </p>

          <h3>What Can Be Reported</h3>
          <ul>
            <li>Illegal content under EU or Cyprus law</li>
            <li>Copyright or trademark infringement</li>
            <li>Personal data violations (GDPR breaches)</li>
            <li>Stolen credentials or data</li>
            <li>Malware or malicious services</li>
            <li>Child sexual abuse material (CSAM) - <strong>also report to <a href="https://www.cybertip.org" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">NCMEC</a></strong></li>
            <li>Terrorist content</li>
            <li>Content violating sanctions (OFAC, EU, UN)</li>
          </ul>

          <h3>What Cannot Be Reported via DSA</h3>
          <ul>
            <li>Content you personally disagree with or find offensive (unless illegal)</li>
            <li>Pricing complaints (use <Link href="/methodology" className="text-blue-600 hover:underline">corrections process</Link> instead)</li>
            <li>Competitive disputes (unless involving illegal activity)</li>
            <li>Terms of Service violations (use regular contact form)</li>
          </ul>

          <h2>How to File a Notice</h2>

          <div className="p-6 bg-blue-50 border-2 border-blue-200 rounded-lg mb-6">
            <h3 className="mt-0">Required Information (Art. 16 DSA)</h3>
            <p>Your notice must include:</p>
            <ol>
              <li><strong>Your contact information</strong> (name, email, and optionally address)</li>
              <li><strong>Listing URL</strong> (direct link to the endpoint listing)</li>
              <li><strong>Legal basis</strong> (which law or right is violated)</li>
              <li><strong>Explanation</strong> (why you believe it's illegal)</li>
              <li><strong>Good faith statement</strong> (declaration that your notice is accurate)</li>
            </ol>
          </div>

          <h3>Electronic Notice Form</h3>
          <form className="border border-gray-300 rounded p-6 my-6 bg-gray-50">
            <div className="mb-4">
              <label className="block text-sm font-bold mb-2" htmlFor="reporter-name">
                Your Name <span className="text-red-600">*</span>
              </label>
              <input 
                className="w-full px-3 py-2 border border-gray-300 rounded"
                type="text"
                id="reporter-name"
                name="reporter-name"
                required
              />
            </div>

            <div className="mb-4">
              <label className="block text-sm font-bold mb-2" htmlFor="reporter-email">
                Your Email <span className="text-red-600">*</span>
              </label>
              <input 
                className="w-full px-3 py-2 border border-gray-300 rounded"
                type="email"
                id="reporter-email"
                name="reporter-email"
                required
              />
            </div>

            <div className="mb-4">
              <label className="block text-sm font-bold mb-2" htmlFor="listing-url">
                Listing URL <span className="text-red-600">*</span>
              </label>
              <input 
                className="w-full px-3 py-2 border border-gray-300 rounded"
                type="url"
                id="listing-url"
                name="listing-url"
                placeholder="https://paidbybots.com/listing/..."
                required
              />
            </div>

            <div className="mb-4">
              <label className="block text-sm font-bold mb-2" htmlFor="legal-basis">
                Legal Basis <span className="text-red-600">*</span>
              </label>
              <select 
                className="w-full px-3 py-2 border border-gray-300 rounded"
                id="legal-basis"
                name="legal-basis"
                required
              >
                <option value="">Select violation type</option>
                <option value="copyright">Copyright infringement</option>
                <option value="trademark">Trademark infringement</option>
                <option value="gdpr">GDPR / personal data violation</option>
                <option value="malware">Malware or malicious content</option>
                <option value="csam">Child sexual abuse material (CSAM)</option>
                <option value="terrorist">Terrorist content</option>
                <option value="sanctions">Sanctions violation</option>
                <option value="stolen-data">Stolen credentials or data</option>
                <option value="fraud">Fraud or scam</option>
                <option value="other-illegal">Other illegal content (specify below)</option>
              </select>
            </div>

            <div className="mb-4">
              <label className="block text-sm font-bold mb-2" htmlFor="explanation">
                Detailed Explanation <span className="text-red-600">*</span>
              </label>
              <textarea 
                className="w-full px-3 py-2 border border-gray-300 rounded"
                id="explanation"
                name="explanation"
                rows={6}
                placeholder="Explain why this listing is illegal. Include specific evidence, applicable laws, and how you are affected."
                required
              />
            </div>

            <div className="mb-4">
              <label className="block text-sm font-bold mb-2" htmlFor="evidence">
                Supporting Evidence (Optional)
              </label>
              <textarea 
                className="w-full px-3 py-2 border border-gray-300 rounded"
                id="evidence"
                name="evidence"
                rows={3}
                placeholder="Links to proof, screenshots (describe them), registration numbers, court orders, etc."
              />
            </div>

            <div className="mb-4">
              <label className="flex items-start">
                <input 
                  type="checkbox"
                  name="good-faith"
                  required
                  className="mt-1 mr-2"
                />
                <span className="text-sm">
                  <strong>Good Faith Statement:</strong> I declare that the information in this notice is accurate and 
                  complete to the best of my knowledge, and that I have a good faith belief that the use of the content 
                  in the manner complained of is not authorized by the rights holder, its agent, or the law. I understand 
                  that filing a false notice may result in legal consequences. <span className="text-red-600">*</span>
                </span>
              </label>
            </div>

            <div className="p-4 bg-yellow-50 border border-yellow-300 rounded mb-4">
              <p className="text-sm text-yellow-900 mb-0">
                <strong>Note:</strong> This form is currently for display only. To file a notice, email the above information to: <strong>{contactEmail}</strong>
              </p>
            </div>

            <button 
              type="submit"
              disabled
              className="bg-gray-400 text-white px-6 py-2 rounded cursor-not-allowed"
            >
              Submit Notice (Email for now)
            </button>
          </form>

          <h2>What Happens After You File</h2>

          <h3>Acknowledgment (Art. 16(4) DSA)</h3>
          <p>
            We will send you a confirmation email within 24 hours acknowledging receipt of your notice.
          </p>

          <h3>Review Process</h3>
          <ol>
            <li><strong>Initial review (1-24 hours):</strong> Check if notice meets DSA requirements</li>
            <li><strong>Investigation (1-7 days):</strong> Verify the claim and determine if content is illegal</li>
            <li><strong>Decision (7 days max):</strong> Remove, leave, or request more information</li>
            <li><strong>Notification:</strong> You and the listing owner are notified of the decision</li>
          </ol>

          <h3>Expedited Review</h3>
          <p>
            Urgent cases (CSAM, imminent harm, court orders) are prioritized and may be acted on within hours.
          </p>

          <h3>Outcomes</h3>
          <ul>
            <li><strong>Content removed:</strong> Listing is taken down within 24-72 hours</li>
            <li><strong>Notice rejected:</strong> Content remains, with explanation of why it's not illegal</li>
            <li><strong>More info needed:</strong> We contact you for clarification</li>
            <li><strong>Referred to authorities:</strong> For criminal matters (CSAM, terrorism, etc.)</li>
          </ul>

          <h2>Counter-Notice (Listing Owner Response)</h2>
          <p>
            If your listing is removed based on a notice, you can file a counter-notice if you believe the removal was incorrect.
          </p>

          <h3>Counter-Notice Requirements</h3>
          <ul>
            <li>Your name and contact information</li>
            <li>Listing URL that was removed</li>
            <li>Explanation of why removal was incorrect (legal argument, evidence)</li>
            <li>Good faith statement</li>
          </ul>

          <h3>Counter-Notice Process</h3>
          <ol>
            <li>Email counter-notice to {contactEmail}</li>
            <li>We review and forward to the original reporter</li>
            <li>If reporter doesn't pursue legal action within 14 days, content may be restored</li>
            <li>If reporter files court action, content stays down pending court decision</li>
          </ol>

          <h2>Repeat Infringers</h2>
          <p>
            Sellers whose listings are repeatedly found to violate laws may be:
          </p>
          <ul>
            <li>Banned from submitting new listings</li>
            <li>Have all existing listings removed</li>
            <li>Reported to law enforcement (for serious violations)</li>
          </ul>

          <h3>Three-Strike Policy</h3>
          <ul>
            <li><strong>First violation:</strong> Warning and removal</li>
            <li><strong>Second violation:</strong> Suspension (90 days)</li>
            <li><strong>Third violation:</strong> Permanent ban</li>
          </ul>
          <p>
            Serious violations (CSAM, terrorism, sanctions) result in immediate permanent ban and law enforcement referral.
          </p>

          <h2>Point of Contact (Art. 11 DSA)</h2>
          <p>
            For DSA-related matters, contact:
          </p>
          <ul>
            <li><strong>Email:</strong> {contactEmail}</li>
            <li><strong>Company:</strong> {companyName}</li>
            <li><strong>Location:</strong> {process.env.NEXT_PUBLIC_COMPANY_LOCATION || 'Larnaca, Cyprus'}</li>
            <li><strong>Languages:</strong> English, Ukrainian, Russian</li>
          </ul>

          <h2>Transparency Reports</h2>
          <p>
            We publish semi-annual transparency reports at <code>/transparency</code> (coming soon) showing:
          </p>
          <ul>
            <li>Number of notices received</li>
            <li>Notices acted upon vs rejected</li>
            <li>Types of violations</li>
            <li>Response times</li>
            <li>Counter-notices and restorations</li>
          </ul>

          <h2>Supervisory Authority</h2>
          <p>
            If you're unsatisfied with our handling of your notice, you may contact:
          </p>
          <ul>
            <li><strong>Cyprus Commissioner for Personal Data Protection</strong></li>
            <li>For matters related to personal data and GDPR</li>
            <li>Website: <a href="https://www.dataprotection.gov.cy" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">dataprotection.gov.cy</a></li>
          </ul>

          <h2>Out-of-Court Dispute Resolution (Art. 21 DSA)</h2>
          <p>
            For disputes about content moderation decisions, you may use certified out-of-court dispute settlement bodies. 
            Available bodies and procedures will be listed here once certified by EU authorities.
          </p>

          <h2>Related Pages</h2>
          <ul>
            <li><Link href="/terms" className="text-blue-600 hover:underline">Terms of Service</Link></li>
            <li><Link href="/acceptable-use" className="text-blue-600 hover:underline">Acceptable Use Policy</Link></li>
            <li><Link href="/privacy" className="text-blue-600 hover:underline">Privacy Policy</Link></li>
            <li><Link href="/methodology" className="text-blue-600 hover:underline">Verification Methodology</Link></li>
            <li><Link href="/imprint" className="text-blue-600 hover:underline">Imprint</Link></li>
          </ul>

          <h2>Emergency Contacts</h2>
          <div className="p-6 bg-red-50 border-2 border-red-300 rounded-lg">
            <h3 className="mt-0 text-red-900">For Urgent Illegal Content</h3>
            <p className="text-red-900">
              <strong>Child Sexual Abuse Material (CSAM):</strong> Report to <a href="https://www.cybertip.org" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">NCMEC CyberTipline</a> immediately, then email us.
            </p>
            <p className="text-red-900 mb-0">
              <strong>Terrorist Content:</strong> Report to Europol's <a href="https://www.europol.europa.eu/report-a-crime/report-terrorist-content-online" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">IRU</a>, then email us.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
