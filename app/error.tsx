'use client';

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-20">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">This page did not load</h1>
      <p className="mt-3 text-muted">Nothing was changed. Try the page again.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 rounded-full bg-warm px-4 py-2 text-sm font-medium text-warm-ink"
      >
        Try again
      </button>
    </main>
  );
}
