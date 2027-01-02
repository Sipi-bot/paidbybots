import Link from 'next/link';

const STATS = [
  { value: '1,712', label: 'paid agent calls analyzed' },
  { value: '20', label: 'external payers served' },
  { value: '250+', label: 'paid x402 endpoints operated' },
  { value: '1,058', label: 'payment resources indexed' },
];

export function TrustStats() {
  return (
    <section aria-label="Verified operating numbers" className="mt-6">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STATS.map((s) => (
          <div key={s.label} className="rounded-lg border border-line bg-surface p-3 text-center">
            <div className="text-xl font-semibold">{s.value}</div>
            <div className="mt-1 text-xs text-muted">{s.label}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">
        Live operating numbers from our own rails, published weekly in the{' '}
        <Link href="/reports/state-of-x402-2026-w53" className="text-warm hover:underline">
          State of x402 report
        </Link>
        .
      </p>
    </section>
  );
}
