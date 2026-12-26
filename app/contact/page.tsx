import type { Metadata } from 'next';
import Link from 'next/link';
import { contactEmail } from '@/lib/discovery-docs';
import { companyName } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Contact the company that operates PaidByBots.',
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  const email = contactEmail();
  const company = companyName();
  const location = process.env.NEXT_PUBLIC_COMPANY_LOCATION || 'Larnaca, Cyprus';
  const registration = process.env.NEXT_PUBLIC_COMPANY_REGISTRATION;
  const vat = process.env.NEXT_PUBLIC_COMPANY_VAT;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            ← Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Contact</h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8">
          <p className="text-gray-800">
            {company} operates this directory. Email is the way to reach us. This page does not collect an address.
          </p>
          <p className="mt-4 text-lg">
            <a href={`mailto:${email}`} className="text-blue-600 hover:underline">
              {email}
            </a>
          </p>

          <h2 className="mt-8 text-lg font-semibold text-gray-900">Company</h2>
          <p className="mt-2 text-gray-800">
            {company}
            <br />
            {location}
            {registration ? (
              <>
                <br />
                Registration: {registration}
              </>
            ) : null}
            {vat ? (
              <>
                <br />
                VAT: {vat}
              </>
            ) : null}
          </p>

          <h2 className="mt-8 text-lg font-semibold text-gray-900">Related pages</h2>
          <ul className="mt-2 space-y-1 text-sm">
            <li>
              <Link href="/imprint" className="text-blue-600 hover:underline">
                Imprint
              </Link>
            </li>
            <li>
              <Link href="/privacy" className="text-blue-600 hover:underline">
                Privacy
              </Link>
            </li>
            <li>
              <Link href="/dsa-notice" className="text-blue-600 hover:underline">
                DSA notice
              </Link>
            </li>
            <li>
              <Link href="/conflict-of-interest" className="text-blue-600 hover:underline">
                Conflict of interest
              </Link>
            </li>
          </ul>
        </div>
      </main>
    </div>
  );
}
