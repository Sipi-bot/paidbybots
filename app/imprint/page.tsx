import Link from 'next/link';
import { THIRD_PARTY_LICENCES } from '@/lib/third-party-licences';

export default function ImprintPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            ← Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Imprint</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <h2>Legal Information</h2>
          
          <p>
            <strong>Service Provider:</strong><br />
            {process.env.NEXT_PUBLIC_COMPANY_NAME || 'Sipiteno Ltd'}<br />
            {process.env.NEXT_PUBLIC_COMPANY_LOCATION || 'Larnaca, Cyprus'}
          </p>

          <p>
            <strong>Registration Number:</strong><br />
            {process.env.NEXT_PUBLIC_COMPANY_REGISTRATION || '[To be added]'}
          </p>

          <p>
            <strong>VAT Number:</strong><br />
            {process.env.NEXT_PUBLIC_COMPANY_VAT || '[To be added]'}
          </p>

          <p>
            <strong>Contact:</strong><br />
            Email: {process.env.NEXT_PUBLIC_CONTACT_EMAIL || '[To be added]'}
          </p>

          <h2>Supervisory Authority</h2>
          <p>
            Cyprus Commissioner for Personal Data Protection<br />
            For data protection matters
          </p>

          <h2>Disclaimers</h2>
          
          <h3>Trademarks</h3>
          <p>
            x402 and the x402 logo design are trademarks of LF Projects, LLC. This service is not affiliated with the x402 Foundation, Coinbase or the Linux Foundation.
          </p>

          <h3>Third-Party Content</h3>
          <p>
            This directory lists paid API endpoints operated by third parties. We provide information about these endpoints but are not responsible for their operation, availability, accuracy, or the services they provide.
          </p>

          <h3>No Warranties</h3>
          <p>
            We verify technical x402 compliance only. We make no guarantees about endpoint uptime, data quality, pricing accuracy, or seller trustworthiness.
          </p>

          <h2>Data Sources & Attribution</h2>
          <p>
            Listings in this directory come from:
          </p>
          <ul>
            <li>Direct seller submissions</li>
            <li>Seller's own published discovery files (OpenAPI, .well-known/x402)</li>
            <li>x402 List (CC BY 4.0) - with attribution</li>
            <li>nohumans.directory (CC BY 4.0) - with attribution</li>
            <li>MCP Registry (CC0)</li>
            {THIRD_PARTY_LICENCES.map((licence) => (
              <li key={licence.id}>
                {licence.name} ({licence.licenceName}){' '}
                <a href={licence.sourceUrl} className="text-blue-600 hover:underline">{licence.sourceUrl}</a>
                {' — '}
                <a href={licence.licenceUrl} className="text-blue-600 hover:underline">licence</a>
                {'. '}
                {licence.notice}
              </li>
            ))}
          </ul>
          <p>
            See our <Link href="/attribution" className="text-blue-600 hover:underline">attribution page</Link> for full details.
          </p>

          <h2>Liability Limitation</h2>
          <p>
            To the fullest extent permitted by Cyprus law, our liability is limited to intentional acts and gross negligence. See our <Link href="/terms" className="text-blue-600 hover:underline">Terms of Service</Link> for full legal terms.
          </p>
        </div>
      </main>
    </div>
  );
}
