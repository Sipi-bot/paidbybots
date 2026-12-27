import Link from 'next/link';

export const metadata = {
  title: 'Datenschaz case | PaidByBots',
  description: 'Datenschaz on PaidByBots: 11 of 11 routes claimed and Verified 402, with 0 price drift flags.',
};

export default function DatenschazCasePage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Link href="/" className="text-blue-600 hover:underline text-sm">
            Back to directory
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mt-4">Datenschaz case</h1>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-lg shadow p-8 prose max-w-none">
          <p>Datenschaz on PaidByBots: 11 of 11 routes claimed and Verified 402, with 0 price drift flags. An empty POST returned 400 for input validation, while the valid published unpaid_probe returned the correct 402 payment challenge. PaidByBots fixed its verifier to use the published probe instead of treating an empty POST as the payment challenge. No revenue, traffic or customer claim is made.</p>
          <p>
            <Link href="/dashboard?host=agents.datenschaz.de" className="text-blue-600 hover:underline">
              View the Datenschaz dashboard
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
